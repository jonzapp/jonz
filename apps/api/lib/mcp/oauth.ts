import "server-only";

import { createClient, type OAuthClient } from "@supabase/supabase-js";
import { allowedClientIds } from "@app/server";

// Apps such as Claude and ChatGPT sign in to /mcp through Supabase Auth's
// OAuth 2.1 server, but register themselves here, on api.jonz.app, not with
// Supabase. Supabase's own open registration stays off (it would let anyone
// add any app, under any name, to Jonz's sign-in: spam, and a way to pass
// for Jonz). This gatekeeper only takes apps that send the person back to
// Claude, ChatGPT or their own computer, hands an app the entry it already
// has rather than adding another, makes at most a few new ones an hour, and
// creates them itself with the service role, on the server only.

/** The scopes Supabase's OAuth server issues that a connected app needs: who you are, and staying signed in. */
export const OAUTH_SCOPES = ["openid", "email", "profile", "offline_access"] as const;

/** Where Claude (claude.ai and claude.com) and ChatGPT finish a connector's sign-in. */
const ASSISTANT_CALLBACKS = new Set([
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
  "https://chatgpt.com/connector_platform_oauth_redirect",
]);
/** ChatGPT's per-connection callback (https://chatgpt.com/connector/oauth/<callback id>). */
const CHATGPT_CALLBACK = /^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]{1,100}$/;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Whether a sign-in may end at `uri`: Claude's or ChatGPT's own callback, or
 * this computer (Claude Code and other local apps listen on a loopback port;
 * a code sent there only ever reaches the machine of the person signing in).
 */
export function callbackAllowed(uri: string): boolean {
  if (ASSISTANT_CALLBACKS.has(uri) || CHATGPT_CALLBACK.test(uri)) return true;
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  return url.protocol === "http:" && LOOPBACK.has(url.hostname) && !url.username && !url.password;
}

const authBase = (supabaseUrl: string) => `${supabaseUrl.replace(/\/+$/, "")}/auth/v1`;

/**
 * The authorization server metadata (RFC 8414) for api.jonz.app: Supabase's
 * sign-in and token endpoints, with registration here.
 */
export function authorizationServer(origin: string, supabaseUrl: string) {
  const auth = authBase(supabaseUrl);
  return {
    issuer: origin,
    authorization_endpoint: `${auth}/oauth/authorize`,
    token_endpoint: `${auth}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    jwks_uri: `${auth}/.well-known/jwks.json`,
    scopes_supported: [...OAUTH_SCOPES],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_basic", "client_secret_post"],
    code_challenge_methods_supported: ["S256"],
  };
}

/** What an app sends to register (RFC 7591); only these fields are read. */
export interface Registration {
  client_name?: unknown;
  client_uri?: unknown;
  redirect_uris?: unknown;
  token_endpoint_auth_method?: unknown;
}

export interface RegisterAnswer {
  status: number;
  body: Record<string, unknown>;
}

/** Supabase's admin API for OAuth clients: the part this uses. */
export interface OAuthAdmin {
  listClients(params: { page?: number; perPage?: number }): Promise<{ data: { clients?: OAuthClient[] } | null; error: unknown }>;
  createClient(params: {
    client_name: string;
    client_uri?: string;
    redirect_uris: string[];
    token_endpoint_auth_method?: "none" | "client_secret_basic" | "client_secret_post";
    grant_types?: ("authorization_code" | "refresh_token")[];
    response_types?: "code"[];
  }): Promise<{ data: OAuthClient | null; error: unknown }>;
}

/** New apps an hour, at most, so nobody can flood the list. */
export const NEW_PER_HOUR = 10;
const HOUR_MS = 60 * 60 * 1000;
const METHODS = new Set(["none", "client_secret_basic", "client_secret_post"]);

const refuse = (description: string, error = "invalid_client_metadata", status = 400): RegisterAnswer => ({
  status,
  body: { error, error_description: description },
});

const sameUris = (a: readonly string[], b: readonly string[]) => [...a].sort().join(" ") === [...b].sort().join(" ");

/**
 * One app's registration (RFC 7591), checked, then made with the service
 * role. With MCP_CLIENT_IDS set (`allowed`), nothing new is made: an app on
 * the list gets its own entry back, and any other is turned away.
 */
export async function registerClient(
  input: Registration,
  oauth: OAuthAdmin,
  { now = new Date(), allowed = allowedClientIds() }: { now?: Date; allowed?: readonly string[] | null } = {},
): Promise<RegisterAnswer> {
  const uris = Array.isArray(input.redirect_uris) ? input.redirect_uris : [];
  if (uris.length === 0 || uris.length > 5 || !uris.every((u): u is string => typeof u === "string")) {
    return refuse("redirect_uris must list between 1 and 5 addresses", "invalid_redirect_uri");
  }
  if (!uris.every(callbackAllowed)) {
    return refuse("Jonz only connects Claude, ChatGPT, or an app on your own computer", "invalid_redirect_uri");
  }
  const method = input.token_endpoint_auth_method ?? "client_secret_basic";
  if (typeof method !== "string" || !METHODS.has(method)) {
    return refuse("token_endpoint_auth_method must be none, client_secret_basic or client_secret_post");
  }
  const name = typeof input.client_name === "string" && input.client_name.trim() ? input.client_name.trim().slice(0, 80) : "MCP client";
  const clientUri = typeof input.client_uri === "string" && /^https:\/\/\S{1,200}$/.test(input.client_uri) ? input.client_uri : undefined;

  const existing = await everyClient(oauth);

  // A public app has no secret to hand back, so the same app asking again gets
  // the entry it already has: nothing new to clutter the list.
  const same = existing.find(
    (c) =>
      method === "none" &&
      c.client_type === "public" &&
      c.client_name === name &&
      sameUris(c.redirect_uris, uris) &&
      (!allowed || allowed.includes(c.client_id)),
  );
  if (same) return { status: 201, body: describe(same) };
  if (allowed) return refuse("This app isn't allowed to connect to Jonz.", "access_denied", 403);

  const since = now.getTime() - HOUR_MS;
  if (existing.filter((c) => Date.parse(c.created_at) > since).length >= NEW_PER_HOUR) {
    return refuse("Too many new apps this hour. Try again later.", "temporarily_unavailable", 429);
  }

  const { data: created, error } = await oauth.createClient({
    client_name: name,
    client_uri: clientUri,
    redirect_uris: uris,
    token_endpoint_auth_method: method as "none" | "client_secret_basic" | "client_secret_post",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  });
  if (error || !created) throw error ?? new Error("no client came back");
  return { status: 201, body: describe(created) };
}

const PAGE = 100;

/** Every app registered so far, a page at a time. */
async function everyClient(oauth: OAuthAdmin): Promise<OAuthClient[]> {
  const all: OAuthClient[] = [];
  for (let page = 1; page <= 100; page++) {
    const { data, error } = await oauth.listClients({ page, perPage: PAGE });
    if (error) throw error;
    const clients = data?.clients ?? [];
    all.push(...clients);
    if (clients.length < PAGE) break;
  }
  return all;
}

/** The registration answer (RFC 7591 §3.2.1). The secret only on the answer that made it. */
function describe(client: OAuthClient) {
  return {
    client_id: client.client_id,
    ...(client.client_secret ? { client_secret: client.client_secret, client_secret_expires_at: 0 } : {}),
    client_id_issued_at: Math.floor(Date.parse(client.created_at) / 1000),
    client_name: client.client_name,
    ...(client.client_uri ? { client_uri: client.client_uri } : {}),
    redirect_uris: client.redirect_uris,
    token_endpoint_auth_method: client.token_endpoint_auth_method,
    grant_types: client.grant_types,
    response_types: client.response_types,
  };
}

/** Supabase's OAuth admin API, with the service role: on the server only. */
export function oauthAdmin(): OAuthAdmin {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin.oauth;
}
