// One way in for every caller (the /v1 API, MCP, Ask Jonz cards): the same
// checks, in the same order, for every operation in the registry.
//
//   client version → token → rate limit → input →
//   [one transaction] idempotency → [as the person] permission → House Pass →
//   [as the API] the person's approval, for a connected app's destructive write →
//   the database function (or the operation's server handler) →
//   output → [as the API] audit row + idempotency record
//
// The database checks again (RLS, can()), so a gap here is still refused there.
// Nothing is kept in this process between requests: any instance can serve any
// request, and two requests with one Idempotency-Key on two instances queue on
// a database lock, so the second gets the first one's answer.

import { createHash, randomUUID } from "node:crypto";

import { ASK_REFS, hasPass, passOf, type Operation } from "@app/core";
import type postgres from "postgres";
import { z } from "zod";

import type { Claims, TokenVerifier } from "./auth";
import { appGrant, appOf, onlyInJonz, onlyListedApps, withApp } from "./apps";
import { checkClient, type ClientInfo, type MinimumBuilds } from "./client";
import { becomeApi, becomePerson, callFunction, signatures, type Sql, type Tx } from "./db";
import { internalProblem, Problem } from "./problem";

export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/** What a server handler gets: the transaction (already the person), who they are, their token, and the checked input. */
export interface HandlerContext {
  tx: Tx;
  /** The pool `tx` came from: for reading the catalog, never for the operation's own work. */
  pool: Sql;
  claims: Claims;
  /** The person's access token, already checked: for a service that acts as them (Supabase Auth, Storage). */
  token: string;
  /** The page that sent the request (its Origin header), if a browser sent it: where to send the browser back to. */
  origin: string | null;
  input: Record<string, unknown>;
  now: Date;
}

/** An operation as the API serves it: the registry entry plus its contract. */
export interface ApiOperation {
  name: string;
  operation: Operation;
  input: z.ZodType<Record<string, unknown>>;
  output: z.ZodType;
  http: { method: HttpMethod; path: string };
  /** The database function's arguments for an input. Default: camelCase keys as p_snake_case. */
  rpcArgs?: (input: Record<string, unknown>) => Record<string, unknown>;
  /**
   * For operations whose logic lives in TypeScript (`rpc.server`, or no
   * database function at all): runs in place of the database function,
   * after the same checks, as the person.
   */
  handler?: (context: HandlerContext) => Promise<unknown>;
  /** Turns the function's answer into the contract's shape (camelCase keys, a page). Default: as it comes. */
  fromResult?: (raw: unknown, input: Record<string, unknown>) => unknown;
  /**
   * Being retired: answered with Deprecation (RFC 9745) and Sunset (RFC 8594)
   * headers from `since`, and removed no sooner than `sunset`, at least six
   * months later. `link` is the page that says what to use instead.
   */
  deprecated?: { since: Date; sunset: Date; link?: string };
}

export interface RequestContext {
  authorization?: string | null;
  client?: string | null;
  idempotencyKey?: string | null;
  requestId?: string;
  /** The request's Origin header, for a handler that sends a browser back to the page that asked. */
  origin?: string | null;
  /** Who is calling: "api", "mcp" or "ask". Written to the audit row. */
  via?: "api" | "mcp" | "ask";
}

export interface ExecutorOptions {
  sql: Sql;
  verify: TokenVerifier;
  operations: readonly ApiOperation[];
  minimumBuilds?: MinimumBuilds;
  /** Requests per person per minute: reads, and writes. */
  limits?: { read: number; write: number };
  /** The clock, for Pass checks, rate-limit windows and key expiry. Tests pass a pretend one. */
  now?: () => Date;
  /** Where the person approves a connected app's request, by its id. */
  approvalUrl?: (id: string) => string;
  /** The connected apps (OAuth client ids) that may call at all; null or unset, any (MCP_CLIENT_IDS, allowedClientIds). */
  allowedClients?: readonly string[] | null;
}

export interface Result {
  status: 200 | 201;
  body: unknown;
  replayed?: boolean;
  requestId: string;
}

export const IDEMPOTENCY_TTL_MS = 86_400_000;
/** How long a connected app's request waits for the person's approval, and an approval for the app's retry. */
export const APPROVAL_TTL_MS = 15 * 60_000;
export const APPROVAL_URL = (id: string) => `https://jonz.app/approve/${id}`;

/** Whether a write changes what people already see (`heldForApps`): always, or when its input's key isn't the safe value. */
function touchesWhatShows(op: Operation, input: Record<string, unknown>): boolean {
  if (!op.heldForApps) return false;
  const unless = op.heldForApps.unless;
  if (!unless) return true;
  return unless.is === null ? input[unless.key] != null : input[unless.key] !== unless.is;
}

/**
 * Whether this request needs the person's own approval in Jonz first: a
 * write that can't be undone (`destructive`), or one that changes what
 * people already see (`heldForApps`), asked by a connected app (through
 * /mcp, or with an OAuth client's token anywhere).
 */
export const needsApproval = (op: Operation, request: AppRequest) => (op.destructive === true || touchesWhatShows(op, request.input)) && fromAnApp(request);

type AppRequest = { claims: Claims; via: RequestContext["via"]; input: Record<string, unknown> };
const fromAnApp = (request: AppRequest) => request.via === "mcp" || typeof request.claims.client_id === "string";

/** The saved row to read before an app's write its input alone lets through (`heldForApps.unless.saved`): the one it names, if it names one. */
export function savedRowToCheck(op: Operation, request: AppRequest): SavedRowCheck | null {
  const unless = op.heldForApps?.unless;
  const id = unless?.saved ? request.input[unless.saved.id] : null;
  if (!unless?.saved || typeof id !== "string" || !fromAnApp(request) || needsApproval(op, request)) return null;
  return { table: unless.saved.table, column: unless.saved.column, id, is: unless.is };
}
type SavedRowCheck = { table: string; column: string; id: string; is: string | null };

/**
 * Whether the saved row shows something already: anything but the safe
 * value, or a row the person can't read. Read as the person, in the write's
 * own transaction, just before it runs.
 */
async function savedRowShows(tx: Tx, check: SavedRowCheck): Promise<boolean> {
  const [row] = await tx<{ value: string | null }[]>`
    select ${tx(check.column)}::text as value from public.${tx(check.table)} where id = ${check.id}::uuid`;
  return !row || row.value !== check.is;
}
/** The least notice before a deprecated operation may go: six months (182 days). */
export const SUNSET_NOTICE_MS = 182 * 86_400_000;

const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
export const defaultRpcArgs = (input: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(input).map(([k, v]) => [`p_${snake(k)}`, v]));

/**
 * Input keys that name a row under a house, and where that row is: the
 * registry's own map (ASK_REFS), which Ask Jonz resolves ids by too.
 */
export const HOUSE_FROM: readonly (readonly [string, string, string])[] = Object.entries(ASK_REFS)
  .filter(([, ref]) => !ref.many)
  .map(([key, ref]) => [key, ref.table, ref.column] as const);

const PG_TO_PROBLEM: Record<string, [Problem["code"], string]> = {
  "42501": ["forbidden", "You can't do that in this house."],
  "23505": ["conflict", "That's already been done."],
  "40001": ["conflict", "Someone else changed this at the same moment. Try again."],
  "40P01": ["conflict", "Someone else changed this at the same moment. Try again."],
};

/** The token in `Authorization: Bearer <token>`, which `verify` has already checked. */
const bearerToken = (authorization?: string | null) => authorization?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? "";

/** A database error as a Problem. Only errors a function raised on purpose pass their words on. */
export function fromDatabase(error: unknown): Problem {
  const e = error as { code?: string; message?: string };
  const known = e.code ? PG_TO_PROBLEM[e.code] : undefined;
  if (known) return new Problem(known[0], known[1]);
  // Our functions raise on purpose with P0001 or 22023: those words are for people.
  if (e.code === "P0001" || e.code === "22023") return new Problem("rejected", e.message ?? "That can't be done.");
  // Postgres's own data and constraint errors name columns and constraints: say what, not where.
  if (e.code?.startsWith("22")) return new Problem("rejected", "That value isn't allowed.");
  if (e.code?.startsWith("23")) return new Problem("rejected", "That doesn't fit with what's already saved.");
  return internalProblem();
}

/** The fingerprint an Idempotency-Key is tied to: the operation and its checked input. */
export function requestHash(name: string, input: unknown): string {
  return createHash("sha256").update(`${name}\n${stableJson(input)}`).digest("hex");
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** What an executor is made of: the options, with their defaults filled in. */
interface Engine {
  sql: Sql;
  verify: TokenVerifier;
  now: () => Date;
  limits: { read: number; write: number };
  minimumBuilds: MinimumBuilds;
  signatureOf: ReturnType<typeof signatures>;
  approvalUrl: (id: string) => string;
  allowedClients: readonly string[] | null;
  byName: Map<string, ApiOperation>;
}

/** One request, checked as far as it can be before its transaction opens. */
interface Call {
  name: string;
  op: ApiOperation;
  context: RequestContext;
  requestId: string;
  client: ClientInfo | null;
  claims: Claims;
  at: Date;
  input: Record<string, unknown>;
  /** The Idempotency-Key of a write, if it sent one. */
  key: string | null;
  /** Whether the person must approve it in Jonz first. */
  approval: boolean;
  /** A saved row that decides whether they must, read in the transaction. */
  savedRow: SavedRowCheck | null;
  /** The request's fingerprint, when a key or an approval is tied to it. */
  hash: string | null;
  status: 200 | 201;
}

type Outcome = { body: unknown; replayed: boolean; status: 200 | 201 } | { ask: string | null };

export function createExecutor(options: ExecutorOptions) {
  checkOperations(options.operations);
  const engine: Engine = {
    sql: options.sql,
    verify: options.verify,
    now: options.now ?? (() => new Date()),
    limits: options.limits ?? { read: 300, write: 60 },
    minimumBuilds: options.minimumBuilds ?? {},
    signatureOf: signatures(options.sql),
    approvalUrl: options.approvalUrl ?? APPROVAL_URL,
    allowedClients: options.allowedClients ?? null,
    byName: new Map(options.operations.map((o) => [o.name, o])),
  };

  return async function execute(name: string, context: RequestContext, rawInput: unknown): Promise<Result> {
    const requestId = context.requestId ?? randomUUID();
    try {
      return await run(engine, { name, context, rawInput, requestId });
    } catch (error) {
      if (error instanceof Problem) throw error;
      const problem = fromDatabase(error);
      if (problem.code === "internal") console.error(`[${requestId}] ${name} failed`, error);
      throw problem;
    }
  };
}

export type Executor = ReturnType<typeof createExecutor>;

/** Refuses, at start-up, a registry whose operations can't be served as they're described. */
function checkOperations(operations: readonly ApiOperation[]) {
  for (const op of operations) {
    if (!op.handler && !op.operation.rpc?.name) throw new Error(`${op.name} has neither a database function nor a handler`);
    if (op.handler && op.operation.rpc && !op.operation.rpc.server && !op.operation.server) throw new Error(`${op.name} has a handler but runs its database function alone`);
    if (!op.handler && op.operation.rpc?.server) throw new Error(`${op.name} runs on the server but has no handler`);
    if (op.deprecated && op.deprecated.sunset.getTime() - op.deprecated.since.getTime() < SUNSET_NOTICE_MS) {
      throw new Error(`${op.name} sunsets less than six months after it was deprecated`);
    }
  }
}

async function rateLimit(engine: Engine, who: { userId: string; effect: "read" | "write" }, at: Date) {
  const window = new Date(Math.floor(at.getTime() / 60_000) * 60_000);
  const [row] = await engine.sql<{ request_count: number }[]>`
    insert into public.api_rate_limits (bucket, window_started_at, request_count)
    values (${`${who.userId}:${who.effect}`}, ${window}, 1)
    on conflict (bucket, window_started_at) do update set request_count = public.api_rate_limits.request_count + 1
    returning request_count`;
  if (row.request_count > engine.limits[who.effect]) {
    const retry = Math.max(1, Math.ceil((window.getTime() + 60_000 - at.getTime()) / 1000));
    throw new Problem("rate_limited", "That's a lot of requests. Wait a moment and try again.", { "Retry-After": String(retry) });
  }
}

/**
 * The house a house operation acts in: its houseId, or the house of the
 * row it names (an assignment, a dispute…), read as the person so RLS
 * decides whether they can see it. Failing those, the house they're in
 * (a person is in one house at a time). Null for other scopes.
 */
async function houseOf(tx: Tx, op: ApiOperation, input: Record<string, unknown>): Promise<string | null> {
  if (op.operation.scope !== "house") return null;
  if (typeof input.houseId === "string") return input.houseId;
  for (const [key, table, column] of HOUSE_FROM) {
    const value = input[key];
    if (typeof value !== "string") continue;
    const [row] = await tx.unsafe<{ house_id: string }[]>(`select house_id from public.${table} where ${column} = $1::uuid limit 1`, [value]);
    if (!row) throw new Problem("not_found", "That isn't there, or isn't yours to see.");
    return row.house_id;
  }
  const rows = await tx<{ house_id: string }[]>`select house_id from public.members where user_id = (select auth.uid()) limit 2`;
  if (rows.length !== 1) throw new Problem("invalid_input", "Which house? Name it with houseId.");
  return rows[0].house_id;
}

async function guard(tx: Tx, op: ApiOperation, house: string | null) {
  const g = op.operation.guard;
  if (g.by !== "permission") return;
  const permission = g.permission;
  if (op.operation.scope === "house") {
    const rows = await tx<{ p: string }[]>`select p from public.my_permissions(${house}::uuid) p`;
    if (!rows.some((r) => r.p === permission)) throw new Problem("forbidden", `You need ${permission} in this house.`);
  } else if (op.operation.scope === "app") {
    const [row] = await tx<{ p: string[] | null }[]>`select public.my_app_permissions() as p`;
    if (!(row.p ?? []).includes(permission)) throw new Problem("forbidden", `You need ${permission}.`);
  }
  // Account operations: being signed in is the permission; the function only touches your own rows.
}

/** The House Pass, when the operation needs it: always, or only when the input that turns its feature on is set. */
async function entitlement(tx: Tx, call: Call, house: string | null) {
  const { op, input } = call;
  const feature = op.operation.entitlement;
  if (!feature || !house) return;
  const when = op.operation.entitlementWhen;
  if (when && (input[when] === undefined || input[when] === null || input[when] === "")) return;
  const [row] = await tx<{ pass_plan: string; pass_ends_at: string | null; pass_bought_by: string | null }[]>`
    select pass_plan, pass_ends_at, pass_bought_by from public.houses where id = ${house}::uuid`;
  if (!row || !hasPass(passOf(row), call.at)) {
    throw new Problem("pass_required", "This needs a House Pass.");
  }
}

/**
 * Uses the person's approval of exactly this request, from the same app, once: true if there
 * was one. Runs as the API, in the operation's own transaction, so a write
 * that then fails leaves the approval unused.
 */
async function useApproval(tx: Tx, call: Call): Promise<boolean> {
  const [used] = await tx<{ id: string }[]>`
    update public.api_approvals set used_at = ${call.at}
    where id = (
      select id from public.api_approvals
      where user_id = ${call.claims.sub}::uuid and request_hash = ${call.hash} and approved_at is not null
        and client_id is not distinct from ${appOf(call.claims)}
        and used_at is null and expires_at > ${call.at}
      order by approved_at
      limit 1
      for update skip locked)
    returning id`;
  return Boolean(used);
}

/** Asks the person: the same waiting request again, or a new one. Throws forbidden with the approvalUrl, or plain forbidden if they said no. */
async function askApproval(engine: Engine, call: Call, house: string | null): Promise<never> {
  const { sql } = engine;
  const { name, input, claims, hash, at } = call;
  const [latest] = await sql<{ id: string; declined_at: Date | null }[]>`
    select id, declined_at from public.api_approvals
    where user_id = ${claims.sub}::uuid and request_hash = ${hash} and approved_at is null and expires_at > ${at}
      and client_id is not distinct from ${appOf(claims)}
    order by created_at desc
    limit 1`;
  if (latest?.declined_at) throw new Problem("forbidden", "You said no to this in Jonz.");
  const id =
    latest?.id ??
    (
      await sql<{ id: string }[]>`
        insert into public.api_approvals (user_id, operation, request_hash, input, house_id, client_id, needs_owner_code, expires_at, created_at)
        values (${claims.sub}::uuid, ${name}, ${hash}, ${sql.json(input as postgres.JSONValue)}, ${house}::uuid,
                ${appOf(claims)}, ${call.op.operation.scope === "app"}, ${new Date(at.getTime() + APPROVAL_TTL_MS)}, ${at})
        returning id`
    )[0].id;
  const url = engine.approvalUrl(id);
  const why = call.op.operation.destructive ? "This can't be undone" : "This waits for your OK";
  throw new Problem("forbidden", `${why}, so approve it in Jonz first: ${url}`, {}, { approvalUrl: url });
}

/** Everything checked before the transaction: the client, the token, the limits and the input. */
async function prepare(engine: Engine, request: { name: string; context: RequestContext; rawInput: unknown; requestId: string }): Promise<Call> {
  const { name, context, requestId } = request;
  const op = engine.byName.get(name);
  if (!op) throw new Problem("not_found", "There's no such operation.");
  const client: ClientInfo | null = checkClient(context.client, engine.minimumBuilds);
  const token: Claims = await withApp(engine.sql, await engine.verify(context.authorization));
  const at = engine.now();
  const effect = op.operation.effect;
  onlyListedApps(token, engine.allowedClients);
  onlyInJonz(token, op.operation);
  const claims = await appGrant(engine.sql, token, effect);
  await rateLimit(engine, { userId: claims.sub, effect }, at);

  const parsed = op.input.safeParse(request.rawInput ?? {});
  if (!parsed.success) throw new Problem("invalid_input", z.prettifyError(parsed.error));
  const input = parsed.data;

  const key = effect === "write" ? context.idempotencyKey?.trim() || null : null;
  if (key && key.length > 255) throw new Problem("invalid_input", "Idempotency-Key is longer than 255 characters.");
  const approval = needsApproval(op.operation, { claims, via: context.via, input });
  const savedRow = savedRowToCheck(op.operation, { claims, via: context.via, input });
  const hash = key || approval || savedRow ? requestHash(name, input) : null;
  return { name, op, context, requestId, client, claims, at, input, key, approval, savedRow, hash, status: effect === "write" ? 201 : 200 };
}

async function run(engine: Engine, request: { name: string; context: RequestContext; rawInput: unknown; requestId: string }): Promise<Result> {
  const call = await prepare(engine, request);
  const { op, requestId } = call;
  const fn = op.operation.rpc?.name;
  const signature = op.handler || !fn ? null : await engine.signatureOf(fn);
  const outcome = (await engine.sql.begin((tx) => inTransaction(tx, engine, { call, signature }))) as Outcome;
  // Nothing ran: the person hasn't approved this yet.
  if ("ask" in outcome) return askApproval(engine, call, outcome.ask);
  return outcome.replayed ? { ...outcome, requestId } : { status: outcome.status, body: outcome.body, requestId };
}

type Signature = Awaited<ReturnType<Engine["signatureOf"]>>;

/** The request's one transaction: the key's earlier answer, or the checks as the person, the work, and its records. */
async function inTransaction(tx: Tx, engine: Engine, work: { call: Call; signature: Signature | null }): Promise<Outcome> {
  const { call } = work;
  const { op, claims, input } = call;
  const seen = await earlierAnswer(tx, call);
  if (seen) return seen;

  await becomePerson(tx, claims);
  const house = await houseOf(tx, op, input);
  await guard(tx, op, house);
  await entitlement(tx, call, house);
  if (call.approval || (call.savedRow && (await savedRowShows(tx, call.savedRow)))) {
    await becomeApi(tx);
    if (!(await useApproval(tx, call))) return { ask: house };
    await becomePerson(tx, claims);
  }
  const body = await perform(tx, engine, work);
  if (op.operation.effect === "write") await record(tx, engine, { call, house, body });
  return { body, replayed: false, status: call.status };
}

/** What this Idempotency-Key was answered with before, if it was: the same answer again. */
async function earlierAnswer(tx: Tx, call: Call): Promise<Outcome | null> {
  const { key, claims, at } = call;
  if (!key) return null;
  // Same person, same key: one at a time, on any instance, until this transaction ends.
  await tx`select pg_advisory_xact_lock(hashtextextended(${`${claims.sub}:${key}`}, 0))`;
  const [seen] = await tx<{ request_hash: string; status: number; response: unknown }[]>`
    select request_hash, status, response from public.api_idempotency_keys
    where user_id = ${claims.sub}::uuid and key = ${key} and created_at > ${new Date(at.getTime() - IDEMPOTENCY_TTL_MS)}`;
  if (!seen) return null;
  if (seen.request_hash !== call.hash) throw new Problem("idempotency_mismatch", "That Idempotency-Key was already used for a different request.");
  return { body: seen.response, replayed: true, status: seen.status as 200 | 201 };
}

/** Runs the operation (its handler, or its database function) as the person, and checks the answer against its contract. */
async function perform(tx: Tx, engine: Engine, work: { call: Call; signature: Signature | null }): Promise<unknown> {
  const { call, signature } = work;
  const { op, name, claims, context, input } = call;
  const raw = op.handler
    ? await op.handler({ tx, pool: engine.sql, claims, token: bearerToken(context.authorization), origin: context.origin ?? null, input, now: call.at })
    : await callFunction(tx, signature!, op.operation.rpc!.name!, (op.rpcArgs ?? defaultRpcArgs)(input));
  // Checked before commit: a write whose answer breaks its contract is rolled back, not half-reported.
  // Nothing back where the contract wants something: the row isn't there, or RLS hides it.
  if ((raw === null || raw === undefined) && !op.output.safeParse(null).success) {
    throw new Problem("not_found", "That isn't there, or isn't yours to see.");
  }
  const out = op.output.safeParse(op.fromResult ? op.fromResult(raw, input) : raw);
  if (!out.success) {
    console.error(`[${call.requestId}] ${name} returned a shape its contract doesn't allow`, z.prettifyError(out.error));
    throw internalProblem();
  }
  return out.data;
}

/** A write's records, as the API: its audit row, and its answer under its Idempotency-Key. */
async function record(tx: Tx, engine: Engine, done: { call: Call; house: string | null; body: unknown }) {
  const { name, claims, context, client, input, key, at } = done.call;
  await becomeApi(tx);
  const auditHouse = done.house ?? (typeof input.houseId === "string" ? input.houseId : null);
  await tx`
    insert into public.api_audit_entries (user_id, operation, house_id, via, client, request_id)
    values (${claims.sub}::uuid, ${name}, ${auditHouse}::uuid,
            ${context.via ?? "api"}, ${client ? `${client.platform}/${client.version} (${client.build})` : null}, ${done.call.requestId})`;
  if (!key) return;
  const response = engine.sql.json((done.body ?? null) as postgres.JSONValue);
  // An expired record for this key is replaced; a live one can't exist here (we hold the lock and looked).
  await tx`
    insert into public.api_idempotency_keys (user_id, key, operation, request_hash, status, response, created_at)
    values (${claims.sub}::uuid, ${key}, ${name}, ${done.call.hash}, ${done.call.status}, ${response}, ${at})
    on conflict (user_id, key) do update
      set operation = excluded.operation, request_hash = excluded.request_hash, status = excluded.status,
          response = excluded.response, created_at = excluded.created_at`;
}
