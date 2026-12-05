import type { OAuthClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { authorizationServer, callbackAllowed, NEW_PER_HOUR, registerClient, type OAuthAdmin } from "@/lib/mcp/oauth";
import { answerRegistration } from "@/lib/mcp/register";
import { protectedResource } from "@/lib/mcp/server";

/**
 * Registering an app for /mcp on api.jonz.app (lib/mcp/oauth.ts), in place
 * of Supabase's open registration: only Claude's, ChatGPT's and loopback
 * callbacks, the same public app gets its entry back, at most a few new ones
 * an hour, and with MCP_CLIENT_IDS only the listed ones. Supabase's admin API
 * is stood in for; tests/db/mcp-oauth.test.ts runs it against the local stack.
 */

const NOW = new Date("2026-12-05T12:00:00Z");
const CLAUDE = "https://claude.ai/api/mcp/auth_callback";

function client(over: Partial<OAuthClient> = {}): OAuthClient {
  return {
    client_id: "c1",
    client_name: "Claude",
    client_type: "public",
    token_endpoint_auth_method: "none",
    registration_type: "manual",
    redirect_uris: [CLAUDE],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
    ...over,
  } as OAuthClient;
}

function fakeAdmin(existing: OAuthClient[] = []) {
  const createClient = vi.fn(async (params: Parameters<OAuthAdmin["createClient"]>[0]) => ({
    data: client({ ...params, client_id: "new", created_at: NOW.toISOString() } as Partial<OAuthClient>),
    error: null,
  }));
  const listClients = vi.fn(async ({ page = 1, perPage = 100 }: { page?: number; perPage?: number }) => ({
    data: { clients: existing.slice((page - 1) * perPage, page * perPage) },
    error: null,
  }));
  return { listClients, createClient } satisfies OAuthAdmin;
}

const claude = { client_name: "Claude", redirect_uris: [CLAUDE], token_endpoint_auth_method: "none" };

describe("which callbacks may register", () => {
  it("takes Claude's, ChatGPT's and this computer's", () => {
    for (const uri of [
      CLAUDE,
      "https://claude.com/api/mcp/auth_callback",
      "https://chatgpt.com/connector_platform_oauth_redirect",
      "https://chatgpt.com/connector/oauth/abc_123-XY",
      "http://localhost:33418/callback",
      "http://127.0.0.1:6274/oauth/callback",
      "http://[::1]:8080/cb",
    ]) {
      expect(callbackAllowed(uri), uri).toBe(true);
    }
  });

  it("turns away anywhere else, including look-alikes", () => {
    for (const uri of [
      "https://evil.example/cb",
      "https://claude.ai.evil.example/api/mcp/auth_callback",
      "https://claude.ai/api/mcp/auth_callback/../x",
      "http://claude.ai/api/mcp/auth_callback",
      "https://chatgpt.com/connector/oauth/a/b",
      "https://localhost/cb",
      "http://user:pw@localhost/cb",
      "http://localhost.evil.example/cb",
      "javascript:alert(1)",
      "not a url",
    ]) {
      expect(callbackAllowed(uri), uri).toBe(false);
    }
  });
});

describe("api.jonz.app's sign-in metadata", () => {
  it("is its own issuer, with Supabase's sign-in and tokens and registration here", () => {
    const meta = authorizationServer("https://api.jonz.app", "https://x.supabase.co/");
    expect(meta).toMatchObject({
      issuer: "https://api.jonz.app",
      authorization_endpoint: "https://x.supabase.co/auth/v1/oauth/authorize",
      token_endpoint: "https://x.supabase.co/auth/v1/oauth/token",
      registration_endpoint: "https://api.jonz.app/oauth/register",
      code_challenge_methods_supported: ["S256"],
    });
    // /mcp's resource metadata names this server, with the same scopes.
    const resource = protectedResource("https://api.jonz.app");
    expect(resource.authorization_servers).toEqual([meta.issuer]);
    expect(resource.scopes_supported).toEqual(meta.scopes_supported);
  });
});

describe("registering an app", () => {
  it("makes a new app with the service role", async () => {
    const admin = fakeAdmin();
    const answer = await registerClient({ ...claude, client_uri: "https://claude.ai" }, admin, { now: NOW, allowed: null });
    expect(answer).toMatchObject({ status: 201, body: { client_id: "new", client_name: "Claude", redirect_uris: [CLAUDE], token_endpoint_auth_method: "none" } });
    expect(admin.createClient).toHaveBeenCalledWith(expect.objectContaining({ client_name: "Claude", client_uri: "https://claude.ai", redirect_uris: [CLAUDE] }));
  });

  it("hands the same public app its entry back rather than making another", async () => {
    const admin = fakeAdmin([client({ client_id: "old", redirect_uris: [CLAUDE, "https://claude.com/api/mcp/auth_callback"] })]);
    const answer = await registerClient({ ...claude, redirect_uris: ["https://claude.com/api/mcp/auth_callback", CLAUDE] }, admin, { now: NOW, allowed: null });
    expect(answer).toMatchObject({ status: 201, body: { client_id: "old" } });
    expect(answer.body).not.toHaveProperty("client_secret");
    expect(admin.createClient).not.toHaveBeenCalled();
  });

  it("makes a new one for a different name, other callbacks, or an app with a secret", async () => {
    const admin = fakeAdmin([client({ client_id: "old" })]);
    await registerClient({ ...claude, client_name: "Claude Code" }, admin, { now: NOW, allowed: null });
    await registerClient({ ...claude, redirect_uris: ["http://localhost:1234/cb"] }, admin, { now: NOW, allowed: null });
    await registerClient({ ...claude, token_endpoint_auth_method: "client_secret_basic" }, admin, { now: NOW, allowed: null });
    expect(admin.createClient).toHaveBeenCalledTimes(3);
  });

  it("refuses other callbacks, too many, none, and unknown sign-in methods, making nothing", async () => {
    const admin = fakeAdmin();
    const refused = [
      { ...claude, redirect_uris: ["https://evil.example/cb"] },
      { ...claude, redirect_uris: [CLAUDE, "https://evil.example/cb"] },
      { ...claude, redirect_uris: [] },
      { ...claude, redirect_uris: Array(6).fill(CLAUDE) },
      { ...claude, redirect_uris: CLAUDE },
      { ...claude, token_endpoint_auth_method: "private_key_jwt" },
    ];
    for (const input of refused) {
      const answer = await registerClient(input, admin, { now: NOW, allowed: null });
      expect(answer.status, JSON.stringify(input)).toBe(400);
      expect(answer.body.error).toMatch(/^invalid_/);
    }
    expect(admin.createClient).not.toHaveBeenCalled();
  });

  it(`makes at most ${NEW_PER_HOUR} new apps an hour`, async () => {
    const recent = Array.from({ length: NEW_PER_HOUR }, (_, i) => client({ client_id: `r${i}`, client_name: `App ${i}`, created_at: new Date(NOW.getTime() - 30 * 60_000).toISOString() }));
    const full = fakeAdmin(recent);
    await expect(registerClient(claude, full, { now: NOW, allowed: null })).resolves.toMatchObject({ status: 429, body: { error: "temporarily_unavailable" } });
    expect(full.createClient).not.toHaveBeenCalled();
    // An hour on, there's room again.
    const later = new Date(NOW.getTime() + 31 * 60_000);
    await expect(registerClient(claude, fakeAdmin(recent), { now: later, allowed: null })).resolves.toMatchObject({ status: 201 });
  });

  it("still hands an app its own entry back when the hour is full", async () => {
    const recent = Array.from({ length: NEW_PER_HOUR }, (_, i) => client({ client_id: `r${i}`, created_at: NOW.toISOString(), client_name: i === 0 ? "Claude" : `App ${i}` }));
    await expect(registerClient(claude, fakeAdmin(recent), { now: NOW, allowed: null })).resolves.toMatchObject({ status: 201, body: { client_id: "r0" } });
  });

  it("finds an app past the first page of the list", async () => {
    const many = Array.from({ length: 150 }, (_, i) => client({ client_id: `x${i}`, client_name: `App ${i}` }));
    many.push(client({ client_id: "late" }));
    await expect(registerClient(claude, fakeAdmin(many), { now: NOW, allowed: null })).resolves.toMatchObject({ body: { client_id: "late" } });
  });

  it("with an allow-list, hands back only a listed app and makes nothing new", async () => {
    const admin = fakeAdmin([client({ client_id: "listed" })]);
    await expect(registerClient(claude, admin, { now: NOW, allowed: ["listed"] })).resolves.toMatchObject({ status: 201, body: { client_id: "listed" } });
    await expect(registerClient(claude, admin, { now: NOW, allowed: ["other"] })).resolves.toMatchObject({ status: 403, body: { error: "access_denied" } });
    await expect(registerClient({ ...claude, client_name: "New" }, admin, { now: NOW, allowed: ["listed"] })).resolves.toMatchObject({ status: 403 });
    expect(admin.createClient).not.toHaveBeenCalled();
  });
});

describe("POST /oauth/register", () => {
  const post = (body: string) => new Request("https://api.jonz.app/oauth/register", { method: "POST", headers: { "content-type": "application/json" }, body });

  it("answers the registration, never cached", async () => {
    const res = await answerRegistration(post(JSON.stringify(claude)), () => fakeAdmin());
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ client_id: "new" });
  });

  it("answers what isn't a JSON object as invalid_client_metadata", async () => {
    for (const body of ["nope", "[]", "null"]) {
      const res = await answerRegistration(post(body), () => fakeAdmin());
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "invalid_client_metadata" });
    }
  });

  it("answers a failure on Supabase's side as server_error, with no detail", async () => {
    const broken: OAuthAdmin = { listClients: async () => ({ data: null, error: new Error("db password is hunter2") }), createClient: vi.fn() };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await answerRegistration(post(JSON.stringify(claude)), () => broken);
    expect(res.status).toBe(500);
    expect(await res.text()).not.toMatch(/hunter2/);
    spy.mockRestore();
  });
});
