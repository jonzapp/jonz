// The executor against a database built from the migrations: as the API's own
// role (jonz_api), becoming each person per request. Every check runs at both
// layers: the executor refuses first, and the database refuses the same call
// when the executor's check is taken away.
//
// Needs a stack: `npm run db:start && npm run db:reset`, then
// `npm run test:db -w @app/server`. DB_URL points at it as the superuser.

import { randomBytes, randomUUID } from "node:crypto";

import { OPERATIONS, type Operation } from "@app/core";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Claims, TokenVerifier } from "../../src/auth";
import { connect, type Sql } from "../../src/db";
import { createExecutor, needsApproval, savedRowToCheck, type ApiOperation, type ExecutorOptions } from "../../src/executor";
import { Problem } from "../../src/problem";

const DB_URL = process.env.DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54342/postgres";

// A pretend clock: each test picks its own minute, so rate-limit windows never meet.
const minute = (n: number) => new Date(Date.UTC(2027, 0, 4, 9, n, 30));

let admin: Sql;
let api: Sql;
// alice runs a house, bob is outside it (later a plain member); the others
// start houses of their own (a person may be in one house at a time).
const people = { alice: randomUUID(), bob: randomUUID(), carol: randomUUID(), dan: randomUUID(), erin: randomUUID(), fred: randomUUID() };
const tokens: Record<string, Claims> = {};

/** Tokens are checked in the unit tests; here a header just names the person. */
const verify: TokenVerifier = async (authorization) => {
  const claims = authorization ? tokens[authorization] : undefined;
  if (!claims) throw new Problem("unauthenticated", "Sign in first.");
  return claims;
};
const as = (who: keyof typeof people) => ({ authorization: who, via: "api" as const });

const createHouse: ApiOperation = {
  name: "create_house",
  operation: OPERATIONS.create_house,
  input: z.object({ name: z.string().min(1), timezone: z.string(), currency: z.string(), weekStarts: z.number().int(), kind: z.enum(["housemates", "family"]) }),
  output: z.uuid(),
  http: { method: "POST", path: "/v1/houses" },
};
const myPermissions: ApiOperation = {
  name: "my_permissions",
  operation: OPERATIONS.my_permissions,
  input: z.object({ houseId: z.uuid() }),
  output: z.array(z.string()),
  http: { method: "GET", path: "/v1/houses/{houseId}/permissions" },
  rpcArgs: (i) => ({ h: i.houseId }),
};
const setHouseKind: ApiOperation = {
  name: "set_house_kind",
  operation: OPERATIONS.set_house_kind,
  input: z.object({ houseId: z.uuid(), kind: z.enum(["housemates", "family"]) }),
  output: z.unknown(),
  http: { method: "POST", path: "/v1/houses/{houseId}/kind" },
  rpcArgs: (i) => ({ p_house: i.houseId, p_kind: i.kind }),
};
const whoAmI: ApiOperation = {
  name: "who_am_i",
  operation: { about: "Who the handler runs as", scope: "account", effect: "write", guard: { by: "permission", permission: "account:write_own" }, rpc: { name: "who_am_i", server: true } } as Operation,
  input: z.object({}),
  output: z.object({ role: z.string(), uid: z.string() }),
  http: { method: "POST", path: "/v1/me/who" },
  handler: async ({ tx }) => (await tx<{ role: string; uid: string }[]>`select current_user as role, auth.uid()::text as uid`)[0],
};
/** One only the person in Jonz may run (firstParty), like Jonz's own AI: a read, so read-only is no reason to refuse it. */
const inJonzOnly: ApiOperation = {
  name: "in_jonz_only",
  operation: { about: "Only in Jonz itself", scope: "account", effect: "read", guard: { by: "permission", permission: "account:read" }, server: true, firstParty: true } as Operation,
  input: z.object({}),
  output: z.object({ ran: z.boolean() }),
  http: { method: "GET", path: "/v1/me/in-jonz-only" },
  handler: async () => ({ ran: true }),
};
/** A write an app may make freely only while the house it names is still called "Draft house" (heldForApps, with a saved row). */
const whileDraft: ApiOperation = {
  name: "while_draft",
  operation: {
    about: "Free for an app only while the house is called Draft house",
    scope: "house",
    effect: "write",
    guard: { by: "permission", permission: "house:write" },
    server: true,
    heldForApps: { unless: { key: "name", is: "Draft house", saved: { table: "houses", column: "name", id: "houseId" } } },
  } as Operation,
  input: z.object({ houseId: z.uuid(), name: z.string() }),
  output: z.object({ ran: z.boolean() }),
  http: { method: "POST", path: "/v1/houses/{houseId}/while-draft" },
  handler: async () => ({ ran: true }),
};
/** One an app always waits for, changing nothing when it runs. */
const alwaysHeld: ApiOperation = {
  ...whileDraft,
  name: "always_held",
  operation: { ...whileDraft.operation, about: "Always held for an app", heldForApps: {} },
  http: { method: "POST", path: "/v1/houses/{houseId}/always-held" },
};
const OPS = [createHouse, myPermissions, setHouseKind, whoAmI, inJonzOnly, whileDraft, alwaysHeld];

const executor = (o: Partial<ExecutorOptions> = {}) => createExecutor({ sql: api, verify, operations: OPS, now: () => minute(0), ...o });
const house = { name: "Test House", timezone: "Europe/London", currency: "GBP", weekStarts: 1, kind: "housemates" as const };
const housesBy = async (id: string) => Number((await admin`select count(*)::int as n from public.members where user_id = ${id}::uuid`)[0].n);

beforeAll(async () => {
  admin = postgres(DB_URL, { max: 2, onnotice: () => {} });
  const password = randomBytes(18).toString("hex");
  await admin.unsafe(`alter role jonz_api password '${password}'`);
  const url = new URL(DB_URL);
  url.username = "jonz_api";
  url.password = password;
  api = connect(url.toString(), 4);
  for (const [name, id] of Object.entries(people)) {
    await admin`insert into auth.users (id, email, raw_user_meta_data) values (${id}::uuid, ${`${name}-${id}@test.jonz.app`}, ${admin.json({ full_name: name })})`;
    tokens[name] = { sub: id, role: "authenticated", aud: "authenticated", aal: "aal1" };
  }
  // Alice's token as a connected app (an OAuth client) holds it.
  tokens["alice-app"] = { ...tokens.alice, client_id: "some-app" };
});

afterAll(async () => {
  await admin`delete from public.houses where id in (select house_id from public.members where user_id in ${admin(Object.values(people))})`;
  await admin`delete from auth.users where id in ${admin(Object.values(people))}`;
  await admin.unsafe(`alter role jonz_api password null`);
  await api?.end();
  await admin?.end();
});

describe("the executor", () => {
  let houseId: string;

  it("runs a write as the person, and audits it as the API", async () => {
    const result = await executor()("create_house", { ...as("alice"), client: "ios/1.4.2 (57)", requestId: `req_${people.alice}` }, house);
    expect(result.status).toBe(201);
    houseId = result.body as string;
    const [member] = await admin`select role from public.members where house_id = ${houseId}::uuid and user_id = ${people.alice}::uuid`;
    expect(member.role).toBe("admin");
    const [audit] = await admin`select user_id, operation, via, client, request_id from public.api_audit_entries where request_id = ${`req_${people.alice}`}`;
    expect(audit).toMatchObject({ user_id: people.alice, operation: "create_house", via: "api", client: "ios/1.4.2 (57)" });
  });

  it("runs a server handler as the person too", async () => {
    const result = await executor()("who_am_i", as("alice"), {});
    expect(result.body).toEqual({ role: "authenticated", uid: people.alice });
  });

  it("answers a read with the person's own view", async () => {
    const mine = await executor()("my_permissions", as("alice"), { houseId });
    expect(mine.status).toBe(200);
    expect(mine.body).toContain("house:write");
    const theirs = await executor()("my_permissions", as("bob"), { houseId });
    expect(theirs.body).toEqual([]);
  });

  it("finds the house from the row an operation names, as the person sees it", async () => {
    const [john] = await admin`insert into public.johns (house_id, name, anchor_week) values (${houseId}::uuid, 'Bins', 0) returning id`;
    const raiseFlag: ApiOperation = {
      name: "raise_flag",
      operation: OPERATIONS.raise_flag,
      input: z.object({ johnId: z.uuid() }),
      output: z.unknown(),
      http: { method: "POST", path: "/v1/johns/{johnId}/flags" },
      rpcArgs: (i) => ({ p_john: i.johnId }),
    };
    const undoLatest: ApiOperation = {
      name: "undo_latest",
      operation: OPERATIONS.undo_latest,
      input: z.object({ kind: z.string() }),
      output: z.unknown(),
      http: { method: "POST", path: "/v1/me/actions/undo-latest" },
      rpcArgs: (i) => ({ p_kind: i.kind }),
    };
    const run = createExecutor({ sql: api, verify, operations: [raiseFlag, undoLatest], now: () => minute(8) });
    // Someone outside the house can't see the John, so it isn't there for them.
    await expect(run("raise_flag", as("bob"), { johnId: john.id })).rejects.toMatchObject({ code: "not_found" });
    await expect(run("raise_flag", as("alice"), { johnId: randomUUID() })).rejects.toMatchObject({ code: "not_found" });
    // In the house, the permission is checked against that house and the database has its say.
    const answer = await run("raise_flag", as("alice"), { johnId: john.id }).catch((e: Problem) => e);
    expect(answer instanceof Problem ? answer.code : "ok").not.toMatch(/forbidden|invalid_input|not_found/);
    // No row to go by: the house the person is in, and none if they aren't in one.
    const undo = await run("undo_latest", as("alice"), { kind: "tick" }).catch((e: Problem) => e);
    expect(undo instanceof Problem ? undo.code : "ok").not.toMatch(/forbidden|invalid_input/);
    await expect(run("undo_latest", as("bob"), { kind: "tick" })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("refuses a permission at the API, and the database refuses it too without the API's check", async () => {
    // Someone outside the house, then a member without house:write.
    await expect(executor()("set_house_kind", as("bob"), { houseId, kind: "family" })).rejects.toMatchObject({ code: "forbidden" });
    await admin`insert into public.members (house_id, user_id, role) values (${houseId}::uuid, ${people.bob}::uuid, 'member')`;
    await expect(executor()("set_house_kind", as("bob"), { houseId, kind: "family" })).rejects.toMatchObject({ code: "forbidden", message: "You need house:write in this house." });

    const unguarded: ApiOperation = { ...setHouseKind, operation: { ...setHouseKind.operation, guard: { by: "check" } } as Operation };
    const bare = createExecutor({ sql: api, verify, operations: [unguarded], now: () => minute(1) });
    await expect(bare("set_house_kind", as("bob"), { houseId, kind: "family" })).rejects.toBeInstanceOf(Problem);
    const [h] = await admin`select kind from public.houses where id = ${houseId}::uuid`;
    expect(h.kind).toBe("housemates");
  });

  it("refuses bad input before touching the database", async () => {
    await expect(executor({ now: () => minute(2) })("set_house_kind", as("alice"), { houseId: "not-a-uuid", kind: "family" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(executor({ now: () => minute(2) })("nope", as("alice"), {})).rejects.toMatchObject({ code: "not_found" });
    await expect(executor({ now: () => minute(2) })("create_house", { authorization: "nobody" }, house)).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(executor({ now: () => minute(2), minimumBuilds: { ios: 60 } })("create_house", { ...as("alice"), client: "ios/1.4.2 (57)" }, house)).rejects.toMatchObject({ code: "client_too_old" });
  });

  it("rolls a write back when its answer breaks the contract", async () => {
    const broken = createExecutor({ sql: api, verify, operations: [{ ...createHouse, output: z.number() }], now: () => minute(3) });
    await expect(broken("create_house", as("carol"), house)).rejects.toMatchObject({ code: "internal" });
    expect(await housesBy(people.carol)).toBe(0);
    const [audit] = await admin`select count(*)::int as n from public.api_audit_entries where user_id = ${people.carol}::uuid`;
    expect(audit.n).toBe(0);
  });

  it("answers a repeated Idempotency-Key once, on any instance, even at the same moment", async () => {
    const [one, two] = [executor({ now: () => minute(4) }), executor({ now: () => minute(4) })];
    const key = `key-${randomUUID()}`;
    const [a, b] = await Promise.all([
      one("create_house", { ...as("dan"), idempotencyKey: key }, house),
      two("create_house", { ...as("dan"), idempotencyKey: key }, house),
    ]);
    expect(a.body).toBe(b.body);
    expect([a.replayed, b.replayed].filter(Boolean)).toHaveLength(1);
    await expect(one("create_house", { ...as("dan"), idempotencyKey: key }, house)).resolves.toMatchObject({ replayed: true, body: a.body, status: 201 });
    expect(await housesBy(people.dan)).toBe(1);
    await expect(two("create_house", { ...as("dan"), idempotencyKey: key }, { ...house, name: "Another" })).rejects.toMatchObject({ code: "idempotency_mismatch" });
    // Another person's same key is theirs alone.
    await expect(two("create_house", { ...as("erin"), idempotencyKey: key }, house)).resolves.toMatchObject({ status: 201 });
    // A day later the key is free again: the request runs (and the database says no, Dan has a house).
    const later = executor({ now: () => new Date(minute(4).getTime() + 86_400_000 + 1000) });
    await expect(later("create_house", { ...as("dan"), idempotencyKey: key }, house)).rejects.toMatchObject({ code: "rejected" });
    // Reads ignore the key.
    const read = await one("my_permissions", { ...as("dan"), idempotencyKey: key }, { houseId: a.body });
    expect(read.replayed).toBeUndefined();
  });

  it("limits requests per person per minute, across instances", async () => {
    const limits = { read: 2, write: 1 };
    const [one, two] = [executor({ limits, now: () => minute(5) }), executor({ limits, now: () => minute(5) })];
    await one("my_permissions", as("alice"), { houseId });
    await two("my_permissions", as("alice"), { houseId });
    const refused = await one("my_permissions", as("alice"), { houseId }).catch((e) => e);
    expect(refused).toMatchObject({ code: "rate_limited", headers: { "Retry-After": "30" } });
    // Bob has his own count; the next minute starts again.
    await expect(one("my_permissions", as("bob"), { houseId })).resolves.toMatchObject({ status: 200 });
    await expect(executor({ limits, now: () => minute(6) })("my_permissions", as("alice"), { houseId })).resolves.toMatchObject({ status: 200 });
  });

  it("asks for the House Pass when the house has none", async () => {
    const gated: ApiOperation = { ...myPermissions, operation: { ...myPermissions.operation, entitlement: "history" } as Operation };
    await admin`update public.houses set pass_plan = 'trial', pass_ends_at = ${minute(0)} where id = ${houseId}::uuid`;
    const run = (at: Date) => createExecutor({ sql: api, verify, operations: [gated], now: () => at })("my_permissions", as("alice"), { houseId });
    await expect(run(minute(7))).rejects.toMatchObject({ code: "pass_required", status: 402 });
    await expect(run(new Date(minute(0).getTime() - 60_000))).resolves.toMatchObject({ status: 200 });
  });

  it("asks for the Pass only when the feature it covers is used", async () => {
    const op: ApiOperation = {
      ...myPermissions,
      name: "my_permissions",
      input: z.object({ houseId: z.uuid(), photoPath: z.string().optional() }),
      rpcArgs: (i) => ({ h: i.houseId }),
      operation: { ...myPermissions.operation, entitlement: "photos", entitlementWhen: "photoPath" },
    };
    const run = (input: Record<string, unknown>) => createExecutor({ sql: api, verify, operations: [op], now: () => minute(9) })("my_permissions", as("alice"), input);
    await expect(run({ houseId })).resolves.toMatchObject({ status: 200 });
    await expect(run({ houseId, photoPath: "h/a.jpg" })).rejects.toMatchObject({ code: "pass_required" });
  });

  it("holds a connected app's write that can't be undone until the person approves it in Jonz, then runs it once", async () => {
    const run = executor({ now: () => minute(10) });
    const app = { ...as("alice"), via: "mcp" as const };
    const ask = { houseId, kind: "family" as const };
    // A house with money in it switches on the 1st: what it will be.
    const kind = async () => (await admin`select coalesce(next_kind, kind) as kind from public.houses where id = ${houseId}::uuid`)[0].kind;
    // Only a connected app is held: the person in the app isn't.
    expect(needsApproval(OPERATIONS.set_house_kind, { claims: tokens.alice, via: "api", input: {} })).toBe(false);
    expect(needsApproval(OPERATIONS.set_house_kind, { claims: tokens.alice, via: "mcp", input: {} })).toBe(true);
    expect(needsApproval(OPERATIONS.set_house_kind, { claims: tokens["alice-app"], via: "api", input: {} })).toBe(true);
    expect(needsApproval(OPERATIONS.my_permissions, { claims: tokens.alice, via: "mcp", input: {} })).toBe(false);
    // An everyday write waits only when it changes what people already see (heldForApps).
    const fromApp = { claims: tokens["alice-app"], via: "mcp" as const };
    expect(needsApproval(OPERATIONS.save_article, { ...fromApp, input: { state: "draft" } })).toBe(false);
    expect(needsApproval(OPERATIONS.save_article, { ...fromApp, input: { state: "published" } })).toBe(true);
    expect(needsApproval(OPERATIONS.save_article, { ...fromApp, input: { state: "archived" } })).toBe(true);
    expect(needsApproval(OPERATIONS.save_article, { claims: tokens.alice, via: "api", input: { state: "published" } })).toBe(false);
    // A draft goes through as a new article, or after the article it names is read and found to be a draft too.
    expect(savedRowToCheck(OPERATIONS.save_article, { ...fromApp, input: { articleId: null, state: "draft" } })).toBeNull();
    expect(savedRowToCheck(OPERATIONS.save_article, { ...fromApp, input: { articleId: "an-article", state: "draft" } })).toEqual({ table: "articles", column: "state", id: "an-article", is: "draft" });
    expect(needsApproval(OPERATIONS.site_picture_from_link, { ...fromApp, input: { pictureId: null } })).toBe(false);
    expect(needsApproval(OPERATIONS.site_picture_from_link, { ...fromApp, input: {} })).toBe(false);
    expect(needsApproval(OPERATIONS.site_picture_from_link, { ...fromApp, input: { pictureId: "a-picture" } })).toBe(true);
    expect(needsApproval(OPERATIONS.end_notice, { ...fromApp, input: { noticeId: "a-notice" } })).toBe(true);
    expect(needsApproval(OPERATIONS.end_notice, { claims: tokens.alice, via: "api", input: { noticeId: "a-notice" } })).toBe(false);

    // Through MCP: held, and asked of the person; asking again is the same request.
    const held = await run("set_house_kind", app, ask).catch((e: Problem) => e);
    expect(held).toMatchObject({ code: "forbidden", status: 403, extra: { approvalUrl: expect.any(String) } });
    const url = (held as Problem).extra.approvalUrl!;
    expect(url).toMatch(/^https:\/\/jonz\.app\/approve\/[0-9a-f-]{36}$/);
    const again = await run("set_house_kind", app, ask).catch((e: Problem) => e);
    expect((again as Problem).extra.approvalUrl).toBe(url);
    expect(await kind()).toBe("housemates");
    const id = url.slice(url.lastIndexOf("/") + 1);
    const [row] = await admin`select user_id, operation, house_id, input from public.api_approvals where id = ${id}::uuid`;
    expect(row).toMatchObject({ user_id: people.alice, operation: "set_house_kind", house_id: houseId, input: ask });

    // Someone who can't do it isn't asked at all.
    await expect(run("set_house_kind", { ...as("carol"), via: "mcp" }, ask)).rejects.toMatchObject({ code: "forbidden" });

    // The connected app's own token can't approve it; nor can anyone else.
    const answer = (claims: Claims, approve = true) =>
      admin.begin(async (tx) => {
        await tx`select set_config('role', 'authenticated', true), set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
        return tx`select public.answer_api_approval(${id}::uuid, ${approve})`;
      });
    await expect(answer({ ...tokens.alice, client_id: "some-app" })).rejects.toMatchObject({ code: "42501" });
    await expect(answer(tokens.bob)).rejects.toThrow(/isn't there/);
    // An OAuth client's token is held even outside /mcp (once Alice lets it change things at all).
    await admin`insert into public.connected_apps (user_id, client_id, access) values (${people.alice}::uuid, 'some-app', 'write')`;
    await expect(run("set_house_kind", { ...as("alice"), authorization: "alice-app" }, ask)).rejects.toMatchObject({ code: "forbidden", extra: { approvalUrl: expect.any(String) } });

    // Alice approves it in Jonz: the retry runs, once.
    await answer(tokens.alice);
    await expect(answer(tokens.alice)).rejects.toThrow(/already answered/);
    // It's an approval for the app that asked: the same request from another app isn't let through by it.
    await expect(run("set_house_kind", { ...as("alice"), authorization: "alice-app" }, ask)).rejects.toMatchObject({ code: "forbidden", extra: { approvalUrl: expect.any(String) } });
    expect(await kind()).toBe("housemates");
    await expect(run("set_house_kind", app, ask)).resolves.toMatchObject({ status: 201 });
    expect(await kind()).toBe("family");
    const [used] = await admin`select used_at from public.api_approvals where id = ${id}::uuid`;
    expect(used.used_at).toEqual(minute(10));
    const [audit] = await admin`select via from public.api_audit_entries where user_id = ${people.alice}::uuid and operation = 'set_house_kind'`;
    expect(audit.via).toBe("mcp");
    // A different request (back to housemates) needs its own approval.
    await expect(run("set_house_kind", app, { houseId, kind: "housemates" })).rejects.toMatchObject({ code: "forbidden", extra: { approvalUrl: expect.any(String) } });

    // Declined: said so, and not asked again until it expires.
    const back = await run("set_house_kind", app, { houseId, kind: "housemates" }).catch((e: Problem) => e);
    const backId = (back as Problem).extra.approvalUrl!.split("/").pop()!;
    await admin.begin(async (tx) => {
      await tx`select set_config('role', 'authenticated', true), set_config('request.jwt.claims', ${JSON.stringify(tokens.alice)}, true)`;
      await tx`select public.answer_api_approval(${backId}::uuid, false)`;
    });
    await expect(run("set_house_kind", app, { houseId, kind: "housemates" })).rejects.toMatchObject({ code: "forbidden", message: "You said no to this in Jonz." });
    const later = executor({ now: () => new Date(minute(10).getTime() + 16 * 60_000) });
    const fresh = await later("set_house_kind", app, { houseId, kind: "housemates" }).catch((e: Problem) => e);
    expect((fresh as Problem).extra.approvalUrl).not.toContain(backId);

    // An approval left too long isn't used.
    const late = (fresh as Problem).extra.approvalUrl!.split("/").pop()!;
    await admin`update public.api_approvals set approved_at = ${minute(0)} where id = ${late}::uuid`;
    const tooLate = executor({ now: () => new Date(minute(10).getTime() + 32 * 60_000) });
    await expect(tooLate("set_house_kind", app, { houseId, kind: "housemates" })).rejects.toMatchObject({ code: "forbidden", extra: { approvalUrl: expect.any(String) } });
    expect(await kind()).toBe("family");
  });

  it("lets an app's write that shows nothing through only when the row it names shows nothing either", async () => {
    const run = executor({ now: () => minute(50) });
    const app = { ...as("alice"), via: "mcp" as const };
    const input = { houseId, name: "Draft house" };
    const fromApp = { claims: tokens.alice, via: "mcp" as const, input };
    const [{ name: was }] = await admin`select name from public.houses where id = ${houseId}::uuid`;
    // Its input alone lets it through; the saved row decides, read in the write's own transaction.
    expect(needsApproval(whileDraft.operation, fromApp)).toBe(false);
    expect(savedRowToCheck(whileDraft.operation, fromApp)).toEqual({ table: "houses", column: "name", id: houseId, is: "Draft house" });
    expect(savedRowToCheck(whileDraft.operation, { ...fromApp, via: "api" })).toBeNull();
    expect(savedRowToCheck(whileDraft.operation, { ...fromApp, input: { houseId, name: "Live house" } })).toBeNull();
    // Like a published article saved as a draft: it would change what shows, so it waits.
    await admin`update public.houses set name = 'Live house' where id = ${houseId}::uuid`;
    await expect(run("while_draft", app, input)).rejects.toMatchObject({ code: "forbidden", extra: { approvalUrl: expect.any(String) } });
    // Like a draft saved as a draft: it goes straight through.
    await admin`update public.houses set name = 'Draft house' where id = ${houseId}::uuid`;
    await expect(run("while_draft", app, input)).resolves.toMatchObject({ status: 201, body: { ran: true } });
    await admin`update public.houses set name = ${was} where id = ${houseId}::uuid`;
  });

  it("uses an approval only for the app that asked for it", async () => {
    const run = executor({ now: () => minute(52) });
    tokens["alice-other-app"] = { ...tokens.alice, client_id: "other-app" };
    await admin`
      insert into public.connected_apps (user_id, client_id, access)
      values (${people.alice}::uuid, 'some-app', 'write'), (${people.alice}::uuid, 'other-app', 'write')
      on conflict do nothing`;
    const someApp = { ...as("alice"), authorization: "alice-app" };
    const otherApp = { ...as("alice"), authorization: "alice-other-app" };
    const input = { houseId, name: "Draft house" };
    const asked = await run("always_held", someApp, input).catch((e: Problem) => e);
    const url = (asked as Problem).extra.approvalUrl!;
    await admin.begin(async (tx) => {
      await tx`select set_config('role', 'authenticated', true), set_config('request.jwt.claims', ${JSON.stringify(tokens.alice)}, true)`;
      await tx`select public.answer_api_approval(${url.split("/").pop()!}::uuid, true)`;
    });
    // Another app sending the very same request isn't let through by it: it's asked for its own.
    const other = await run("always_held", otherApp, input).catch((e: Problem) => e);
    expect((other as Problem).extra.approvalUrl).toEqual(expect.any(String));
    expect((other as Problem).extra.approvalUrl).not.toBe(url);
    // The app that asked is.
    await expect(run("always_held", someApp, input)).resolves.toMatchObject({ status: 201, body: { ran: true } });
  });

  it("keeps what's only for the person in Jonz (its own AI, approvals) from every connected app, even one that may change things", async () => {
    const run = executor({ now: () => minute(10) });
    tokens["alice-own-app"] = { ...tokens.alice, client_id: "alices-app" };
    await admin`insert into public.connected_apps (user_id, client_id, access) values (${people.alice}::uuid, 'alices-app', 'write') on conflict do nothing`;
    await expect(run("in_jonz_only", { authorization: "alice", via: "api" }, {})).resolves.toMatchObject({ body: { ran: true } });
    for (const via of ["mcp", "api"] as const) {
      await expect(run("in_jonz_only", { authorization: "alice-own-app", via }, {})).rejects.toMatchObject({ code: "forbidden", message: expect.stringMatching(/Only you/) });
    }
  });

  it("lets a connected app only read until the person lets it change things, and only the person can", async () => {
    const run = executor({ now: () => minute(11) });
    const asApp = (token: string) => ({ authorization: token, via: "mcp" as const });
    tokens["bob-app"] = { ...tokens.bob, client_id: "bobs-app" };
    tokens["bob-other-app"] = { ...tokens.bob, client_id: "bobs-other-app" };
    const access = async () => (await admin`select access from public.connected_apps where user_id = ${people.bob}::uuid and client_id = 'bobs-app'`)[0]?.access ?? null;
    /** Calls a database function as a token, the way PostgREST would. */
    const call = (claims: Claims, query: (tx: postgres.TransactionSql) => Promise<unknown>) =>
      admin.begin(async (tx) => {
        await tx`select set_config('role', 'authenticated', true), set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
        return query(tx);
      });

    // Never picked (no row): it reads, and every change is refused before anything runs, even one that would need approval.
    const approvalsBefore = Number((await admin`select count(*)::int as n from public.api_approvals where user_id = ${people.bob}::uuid`)[0].n);
    await expect(run("my_permissions", asApp("bob-app"), { houseId })).resolves.toMatchObject({ status: 200 });
    await expect(run("who_am_i", asApp("bob-app"), {})).rejects.toMatchObject({ code: "forbidden", message: expect.stringMatching(/can only read/) });
    await expect(run("set_house_kind", asApp("bob-app"), { houseId, kind: "family" })).rejects.toMatchObject({ code: "forbidden", message: expect.stringMatching(/can only read/) });
    // Not even outside /mcp, and no approval was asked for.
    await expect(run("who_am_i", { authorization: "bob-app", via: "api" }, {})).rejects.toMatchObject({ code: "forbidden" });
    expect(Number((await admin`select count(*)::int as n from public.api_approvals where user_id = ${people.bob}::uuid`)[0].n)).toBe(approvalsBefore);

    // The app's own token can't raise its access, or read it; nor can it name another app's.
    await expect(call(tokens["bob-app"], (tx) => tx`select public.set_app_access('bobs-app', 'write')`)).rejects.toMatchObject({ code: "42501" });
    await expect(call(tokens["bob-other-app"], (tx) => tx`select public.set_app_access('bobs-app', 'write')`)).rejects.toMatchObject({ code: "42501" });
    await expect(call(tokens["bob-app"], (tx) => tx`select public.my_app_access()`)).rejects.toMatchObject({ code: "42501" });
    // Nor can anyone write the table directly.
    await expect(call(tokens.bob, (tx) => tx`insert into public.connected_apps (user_id, client_id, access) values (${people.bob}::uuid, 'bobs-app', 'write')`)).rejects.toMatchObject({ code: "42501" });
    await expect(api`insert into public.connected_apps (user_id, client_id, access) values (${people.bob}::uuid, 'bobs-app', 'write')`).rejects.toMatchObject({ code: "42501" });
    expect(await access()).toBeNull();
    // Only the two choices.
    await expect(call(tokens.bob, (tx) => tx`select public.set_app_access('bobs-app', 'admin')`)).rejects.toMatchObject({ code: "22023" });
    await expect(call(tokens.bob, (tx) => tx`select public.set_app_access('', 'write')`)).rejects.toMatchObject({ code: "22023" });

    // Bob, in Jonz, picks Read only: still refused. Then Read and change: it runs.
    await call(tokens.bob, (tx) => tx`select public.set_app_access('bobs-app', 'read')`);
    expect(await access()).toBe("read");
    await expect(run("who_am_i", asApp("bob-app"), {})).rejects.toMatchObject({ code: "forbidden" });
    await call(tokens.bob, (tx) => tx`select public.set_app_access('bobs-app', 'write')`);
    expect(await access()).toBe("write");
    await expect(run("who_am_i", asApp("bob-app"), {})).resolves.toMatchObject({ status: 201, body: { uid: people.bob } });
    // Only that app: his other one still only reads, and Alice's yes for her app is hers alone.
    await expect(run("who_am_i", asApp("bob-other-app"), {})).rejects.toMatchObject({ code: "forbidden" });
    const [mine] = (await call(tokens.bob, (tx) => tx`select public.my_app_access() as a`)) as { a: unknown }[];
    expect(mine.a).toEqual([{ client_id: "bobs-app", access: "write", owner: false, admin_allowed: false }]);
    // Back to Read only: refused again from the next call.
    await call(tokens.bob, (tx) => tx`select public.set_app_access('bobs-app', 'read')`);
    await expect(run("who_am_i", asApp("bob-app"), {})).rejects.toMatchObject({ code: "forbidden" });
    // The person's own token is never held to it.
    await expect(run("who_am_i", as("bob"), {})).resolves.toMatchObject({ status: 201 });
  });

  it("keeps its bookkeeping out of people's reach", async () => {
    for (const table of ["api_audit_entries", "api_idempotency_keys", "api_rate_limits", "api_approvals", "connected_apps"]) {
      const refused = await api
        .begin(async (tx) => {
          await tx`select set_config('role', 'authenticated', true), set_config('request.jwt.claims', ${JSON.stringify(tokens.alice)}, true)`;
          return tx.unsafe(`select * from public.${table} limit 1`);
        })
        .catch((e) => e);
      expect(refused).toMatchObject({ code: "42501" });
    }
    // And the API's role has no rights of its own on people's tables.
    await expect(api`select * from public.houses limit 1`).rejects.toMatchObject({ code: "42501" });
  });
});
