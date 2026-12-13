// The owner's connected app (supabase/migrations/20270223090000_owner_apps.sql),
// against the local stack's own OAuth server, as Claude connects: the owner
// turns on one app's switch on Connected apps, with their code, and from
// then that app's calls may use the admin pages as them. Only the owner role,
// only with the code, only that app, and only while it's the connection they
// had: connecting again, or disconnecting, ends it. Approving one of its
// held admin changes needs the code too, and the audit log names the app.

import { createHash, randomBytes, randomUUID } from "node:crypto";

import { connect, createExecutor, tokenVerifier, type Executor, type Sql } from "@app/server";
import { decodeJwt } from "jose";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it } from "vitest";
import { apiOperation } from "v1";

import { registerClient } from "@/lib/mcp/oauth";
import { protectedResource } from "@/lib/mcp/server";
import { signedInUser, type Actor } from "@/tests/support/clients";
import { ANON_KEY, SERVICE_ROLE_KEY, SUPABASE_URL } from "@/tests/support/env";
import { passSecondFactor } from "@/tests/support/mfa";
import { restoreApiRole } from "../support/api-role";

const DB_URL = process.env.DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54342/postgres";
/** Where Claude finishes a connector's sign-in: only its connections may use the admin pages. */
const CLAUDE_BACK = "https://claude.ai/api/mcp/auth_callback";
/** Each test app's callback, as it registered. */
const backOf = new Map<string, string>();
const OPS = ["owner_status", "owner_site_settings", "save_site_settings", "save_article", "set_app_owner", "set_app_access", "my_app_access", "api_approval", "answer_api_approval"] as const;

let admin: Sql;
let pool: Sql;
let execute: Executor;

beforeAll(async () => {
  admin = postgres(DB_URL, { max: 1, onnotice: () => {} });
  const password = randomBytes(18).toString("hex");
  await admin.unsafe(`alter role jonz_api password '${password}'`);
  const url = new URL(DB_URL);
  url.username = "jonz_api";
  url.password = password;
  pool = connect(url.toString(), 2);
  execute = createExecutor({ sql: pool, verify: tokenVerifier({ supabaseUrl: SUPABASE_URL }), operations: OPS.map((n) => apiOperation(n)) });
});

afterAll(async () => {
  await admin`delete from public.articles where slug like 'owner-app-%'`;
  await admin`update public.site_settings set settings = '{}' where id`;
  await restoreApiRole(admin);
  await pool.end();
  await admin.end();
});

const auth = (path: string, init: RequestInit = {}) =>
  fetch(`${SUPABASE_URL}/auth/v1${path}`, { ...init, redirect: "manual", headers: { apikey: ANON_KEY, ...(init.headers ?? {}) } });

/** An app registered through the API, as Claude registers (or another app, at its own callback): the same name again is the same app (a few new ones an hour). */
async function newApp(name: string, back = CLAUDE_BACK): Promise<string> {
  const oauth = (await import("@supabase/supabase-js")).createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin.oauth;
  const app = { client_name: name, redirect_uris: [back], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
  const registered = await registerClient(app, oauth, { allowed: null });
  const clientId = registered.body.client_id as string;
  backOf.set(clientId, back);
  return clientId;
}

/** The person lets the app in on Jonz's consent page; the app's access token (a session of its own). */
async function connectApp(person: Actor, clientId: string): Promise<string> {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const meta = protectedResource("https://api.jonz.app");
  const back = backOf.get(clientId) ?? CLAUDE_BACK;
  const asked = await auth(`/oauth/authorize?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(back)}&state=s&code_challenge=${challenge}&code_challenge_method=S256&scope=${encodeURIComponent(meta.scopes_supported.join(" "))}&prompt=consent`);
  if (!asked.headers.get("location")) throw new Error(`authorize answered ${asked.status}: ${await asked.text()}`);
  const authorizationId = new URL(asked.headers.get("location")!).searchParams.get("authorization_id")!;
  // The consent page reads what's asked first, which ties the request to the person signed in.
  const details = await person.db.auth.oauth.getAuthorizationDetails(authorizationId);
  if (details.error) throw details.error;
  if (!("authorization_id" in details.data)) return connectedAgain(details.data.redirect_url, { clientId, verifier });
  const { data: allowed, error } = await person.db.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true });
  if (error) throw error;
  return connectedAgain(allowed!.redirect_url, { clientId, verifier });
}

/** Swaps the code on the app's page for its token. */
async function connectedAgain(redirect: string, app: { clientId: string; verifier: string }): Promise<string> {
  const { clientId, verifier } = app;
  const code = new URL(redirect).searchParams.get("code")!;
  const token = await auth("/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: backOf.get(clientId) ?? CLAUDE_BACK, code_verifier: verifier }),
  });
  return `Bearer ${((await token.json()) as { access_token: string }).access_token}`;
}

const bearer = async (person: Actor) => `Bearer ${(await person.db.auth.getSession()).data.session!.access_token}`;

/** A database function as someone whose token says these claims (the code passed or not), straight, as the API runs it. */
const asClaims = (claims: Record<string, unknown>, fn: (tx: postgres.TransactionSql) => Promise<unknown>) =>
  admin.begin(async (tx) => {
    await tx`select set_config('role', 'authenticated', true), set_config('request.jwt.claims', ${JSON.stringify({ role: "authenticated", ...claims })}, true)`;
    return fn(tx);
  });

const draft = (state: "draft" | "published") => ({
  articleId: null, slug: `owner-app-${randomUUID().slice(0, 8)}`, title: "A test article", name: "Test article", meta: "A test", about: "A test article.",
  topic: "sharing", body: "Words.", state, writtenOn: null, showsUpdated: false,
});

it("lets the owner, with their code, let one connected app use the admin pages, and only while it's that connection", async () => {
  const owner = await signedInUser("Owner");
  await admin`insert into public.app_owners (user_id, role) values (${owner.userId}::uuid, 'owner')`;
  // The owner has their authenticator (adding one signs out every session that hasn't passed it, an app's included).
  await passSecondFactor(owner);
  const appName = "Claude test (owner apps)";
  const clientId = await newApp(appName);
  const app = await connectApp(owner, clientId);
  expect(decodeJwt(app.slice(7))).toMatchObject({ client_id: clientId, aal: "aal1" });
  const viaApp = { authorization: app, via: "mcp" as const };
  const inJonz = async () => ({ authorization: await bearer(owner), via: "api" as const });

  // Let it read and change, as the consent page saves it: still no admin page.
  await expect(execute("set_app_access", await inJonz(), { clientId, access: "write" })).resolves.toMatchObject({ status: 201 });
  await expect(execute("owner_status", viaApp, {})).resolves.toMatchObject({ body: { owner: true, mfa: false, permissions: [] } });
  await expect(execute("owner_site_settings", viaApp, {})).rejects.toMatchObject({ code: "forbidden" });

  // Turning the switch on needs the owner's code this session: without it, refused.
  await expect(asClaims({ sub: owner.userId, aal: "aal1" }, (tx) => tx`select public.set_app_owner(${clientId}, true)`)).rejects.toMatchObject({ code: "42501", message: "owner_only" });
  // Support never can, even with the code.
  await expect(asClaims({ sub: owner.userId, aal: "aal2" }, async (tx) => {
    await tx`update public.app_owners set role = 'support' where user_id = ${owner.userId}::uuid`;
    return tx`select public.set_app_owner(${clientId}, true)`;
  })).rejects.toMatchObject({ code: "42501" });
  // The app can't turn on its own switch, through /v1 or straight.
  await expect(execute("set_app_owner", viaApp, { clientId, on: true })).rejects.toMatchObject({ code: "forbidden" });
  await expect(asClaims({ sub: owner.userId, aal: "aal2", client_id: clientId }, (tx) => tx`select public.set_app_owner(${clientId}, true)`)).rejects.toMatchObject({ code: "42501" });

  // With the code: on, and said so on Connected apps, in the audit log.
  await expect(execute("set_app_owner", await inJonz(), { clientId, on: true })).resolves.toMatchObject({ status: 201 });
  await expect(execute("my_app_access", await inJonz(), {})).resolves.toMatchObject({ body: [{ clientId, access: "write", owner: true }] });
  const [on] = await admin<{ action: string; app_name: string | null }[]>`select action, app_name from public.admin_audit where actor = ${owner.userId}::uuid and target_id = ${clientId} order by id desc limit 1`;
  expect(on).toEqual({ action: "app.owner_on", app_name: null });

  // The app now reads the admin pages as the owner.
  await expect(execute("owner_status", viaApp, {})).resolves.toMatchObject({ body: { owner: true, mfa: true, role: "owner" } });
  await expect(execute("owner_site_settings", viaApp, {})).resolves.toMatchObject({ status: 200 });

  // A draft goes straight through, and the audit log names the app.
  const saved = await execute("save_article", viaApp, draft("draft"));
  expect(saved.status).toBe(201);
  const [made] = await admin<{ app_name: string | null }[]>`select app_name from public.admin_audit where target_id = ${saved.body as string} order by id desc limit 1`;
  expect(made.app_name).toBe(appName);

  // Going live waits for the owner's OK, which needs their code.
  const live = draft("published");
  const held = await execute("save_article", viaApp, live).catch((e: { extra: { approvalUrl?: string } }) => e);
  const approvalUrl = (held as { extra: { approvalUrl?: string } }).extra.approvalUrl!;
  expect(approvalUrl).toMatch(/\/approve\/[0-9a-f-]{36}$/);
  const approvalId = approvalUrl.split("/").pop()!;
  await expect(execute("api_approval", await inJonz(), { approvalId })).resolves.toMatchObject({ body: { operation: "save_article", needsOwnerCode: true, appName } });
  await expect(asClaims({ sub: owner.userId, aal: "aal1" }, (tx) => tx`select public.answer_api_approval(${approvalId}::uuid, true)`)).rejects.toMatchObject({ code: "42501", message: "owner_code_needed" });
  await expect(execute("answer_api_approval", await inJonz(), { approvalId, approve: true })).resolves.toMatchObject({ status: 201 });
  const published = await execute("save_article", viaApp, live);
  expect(published.status).toBe(201);
  // Changing a draft is free; putting a published article back to draft takes it off the site, so that waits too.
  const [first] = await admin<{ slug: string }[]>`select slug from public.articles where id = ${saved.body as string}::uuid`;
  const firstAgain = { ...draft("draft"), articleId: saved.body as string, slug: first.slug, body: "New words." };
  await expect(execute("save_article", viaApp, firstAgain)).resolves.toMatchObject({ status: 201 });
  await expect(execute("save_article", viaApp, { ...live, articleId: published.body as string, state: "draft" })).rejects.toMatchObject({ code: "forbidden", extra: { approvalUrl: expect.any(String) } });
  expect((await admin`select state from public.articles where id = ${published.body as string}::uuid`)[0].state).toBe("published");
  // The site's settings always wait.
  await expect(execute("save_site_settings", viaApp, { settings: {} })).rejects.toMatchObject({ code: "forbidden", extra: { approvalUrl: expect.any(String) } });

  // Connecting again makes a new connection, which the switch doesn't cover; the one it covers still works.
  const again = await connectApp(owner, clientId);
  await expect(execute("owner_site_settings", { authorization: again, via: "mcp" }, {})).rejects.toMatchObject({ code: "forbidden" });
  await expect(execute("owner_site_settings", viaApp, {})).resolves.toMatchObject({ status: 200 });
  // A token that claims the code, from an app whose switch is off, holds no role.
  const other = await newApp("Another app (owner apps)");
  await expect(asClaims({ sub: owner.userId, aal: "aal2", client_id: other }, (tx) => tx`select public.my_app_role() as role`)).resolves.toEqual([{ role: null }]);

  // Off: refused again at once. Anyone may turn it off, without the code.
  await expect(asClaims({ sub: owner.userId, aal: "aal1" }, (tx) => tx`select public.set_app_owner(${clientId}, false)`)).resolves.toBeDefined();
  await expect(execute("owner_site_settings", viaApp, {})).rejects.toMatchObject({ code: "forbidden" });
  const [off] = await admin<{ action: string }[]>`select action from public.admin_audit where actor = ${owner.userId}::uuid and target_id = ${clientId} order by id desc limit 1`;
  expect(off.action).toBe("app.owner_off");

  // On again, then disconnected: its token still checks out, but it's no longer the owner's.
  await expect(execute("set_app_owner", await inJonz(), { clientId, on: true })).resolves.toMatchObject({ status: 201 });
  await expect(execute("owner_site_settings", viaApp, {})).resolves.toMatchObject({ status: 200 });
  const { error } = await owner.db.auth.oauth.revokeGrant({ clientId });
  expect(error).toBeNull();
  await expect(execute("owner_site_settings", viaApp, {})).rejects.toMatchObject({ code: "forbidden" });
});

it("knows a connected app by its session, even when its token lost its client_id (Supabase Auth before v2.198)", async () => {
  const owner = await signedInUser("Owner");
  await admin`insert into public.app_owners (user_id, role) values (${owner.userId}::uuid, 'owner')`;
  await passSecondFactor(owner);
  const appName = "Claude test (lost client id)";
  const clientId = await newApp(appName);
  const app = await connectApp(owner, clientId);
  const appSession = decodeJwt(app.slice(7)).session_id as string;
  const ownSession = decodeJwt((await bearer(owner)).slice(7)).session_id as string;
  // As an older Auth answered an app's token that added a factor: aal2, the app's session, no client_id.
  const lost = { sub: owner.userId, aal: "aal2", session_id: appSession };

  await expect(asClaims(lost, (tx) => tx`select public.my_app_role() as role`)).resolves.toEqual([{ role: null }]);
  await expect(asClaims(lost, (tx) => tx`select public.my_app_access()`)).rejects.toMatchObject({ code: "42501" });
  await expect(asClaims(lost, (tx) => tx`select public.set_app_owner(${clientId}, true)`)).rejects.toMatchObject({ code: "42501" });
  await expect(asClaims(lost, async (tx) => (await tx`select set_config('role', 'service_role', true)`, tx`select public.calling_app() as app`))).resolves.toEqual([{ app: appName }]);
  // The owner's own session, with their code, is Jonz itself.
  await expect(asClaims({ sub: owner.userId, aal: "aal2", session_id: ownSession }, (tx) => tx`select public.my_app_role() as role`)).resolves.toEqual([{ role: "owner" }]);
  await expect(asClaims({ sub: owner.userId, aal: "aal2", session_id: ownSession }, async (tx) => (await tx`select set_config('role', 'service_role', true)`, tx`select public.calling_app() as app`))).resolves.toEqual([{ app: null }]);
  // A session id that isn't one is no app.
  await expect(asClaims({ sub: owner.userId, aal: "aal2", session_id: "not-a-session" }, async (tx) => (await tx`select set_config('role', 'service_role', true)`, tx`select public.token_app() as app`))).resolves.toEqual([{ app: null }]);

  // With the switch on, it's still only that app's session that counts.
  await expect(execute("set_app_owner", { authorization: await bearer(owner), via: "api" }, { clientId, on: true })).resolves.toMatchObject({ status: 201 });
  await expect(asClaims(lost, (tx) => tx`select public.my_app_role() as role`)).resolves.toEqual([{ role: "owner" }]);
  await expect(asClaims(lost, (tx) => tx`select public.my_app_access()`)).rejects.toMatchObject({ code: "42501" });
});

it("lets only Claude's own connections use the admin pages: never another assistant or an app on a computer", async () => {
  const owner = await signedInUser("Owner");
  await admin`insert into public.app_owners (user_id, role) values (${owner.userId}::uuid, 'owner')`;
  await passSecondFactor(owner);
  const inJonz = async () => ({ authorization: await bearer(owner), via: "api" as const });
  const claude = await newApp("Claude test (owner apps, claude.com)", "https://claude.com/api/mcp/auth_callback");
  const chatgpt = await newApp("ChatGPT test (owner apps)", "https://chatgpt.com/connector_platform_oauth_redirect");
  const local = await newApp("Claude test (owner apps, on a computer)", "http://localhost:9999/callback");
  const tokens = new Map<string, string>();
  for (const clientId of [claude, chatgpt, local]) {
    tokens.set(clientId, await connectApp(owner, clientId));
    await execute("set_app_access", await inJonz(), { clientId, access: "write" });
  }

  // Connected apps says which of them may have the switch.
  const listed = (await execute("my_app_access", await inJonz(), {})).body as { clientId: string; adminAllowed: boolean }[];
  expect(Object.fromEntries(listed.map((a) => [a.clientId, a.adminAllowed]))).toEqual({ [claude]: true, [chatgpt]: false, [local]: false });

  // Claude's can be turned on; the others can't, even by the owner with their code, whatever name they gave.
  await expect(execute("set_app_owner", await inJonz(), { clientId: claude, on: true })).resolves.toMatchObject({ status: 201 });
  for (const clientId of [chatgpt, local]) {
    await expect(asClaims({ sub: owner.userId, aal: "aal2" }, (tx) => tx`select public.set_app_owner(${clientId}, true)`)).rejects.toMatchObject({ code: "42501", message: "claude_only" });
    await expect(execute("set_app_owner", await inJonz(), { clientId, on: true })).rejects.toMatchObject({ code: "forbidden" });
  }
  await expect(execute("owner_site_settings", { authorization: tokens.get(claude)!, via: "mcp" }, {})).resolves.toMatchObject({ status: 200 });

  // Even with the switch set some other way, an app that isn't Claude's holds no admin role.
  await admin`update public.connected_apps set owner_granted_at = now() where user_id = ${owner.userId}::uuid and client_id = ${local}`;
  await expect(execute("owner_site_settings", { authorization: tokens.get(local)!, via: "mcp" }, {})).rejects.toMatchObject({ code: "forbidden" });

  // Turning it off works for any app.
  await expect(execute("set_app_owner", await inJonz(), { clientId: local, on: false })).resolves.toMatchObject({ status: 201 });
});
