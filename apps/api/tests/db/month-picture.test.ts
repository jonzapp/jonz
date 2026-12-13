// The month's picture for the group chat (docs/specs/month-picture.md)
// against the real stack: read as the person through the executor, drawn
// by Satori, free for every house, and only once the month is over.
//
// The executor runs on a pretend clock, in January 2027; the house's one
// week is in December 2026.

import { randomBytes, randomUUID } from "node:crypto";

import { weekWindow } from "@app/core";
import { connect, createExecutor, Problem, tokenVerifier, type Executor, type Sql } from "@app/server";
import { SignJWT } from "jose";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it } from "vitest";
import { withHandlers } from "v1";

import { V1_HANDLERS } from "@/lib/v1/handlers";
import { addJohns, deal, makeHouse, ZONE, type House } from "@/tests/support/factories";
import { restoreApiRole } from "../support/api-role";

const DB_URL = process.env.DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54342/postgres";
const STACK_SECRET = process.env.SUPABASE_JWT_SECRET ?? "super-secret-jwt-token-with-at-least-32-characters-long";
const NOW = new Date(Date.UTC(2027, 0, 6, 9, 30, 0)); // pretend clock, a Wednesday
const DECEMBER = new Date(Date.UTC(2026, 11, 15, 9, 0, 0));
const DAY = 86_400_000;

let admin: Sql;
let pool: Sql;
let execute: Executor;

interface Picture {
  image: string;
  fileName: string;
  alt: string;
  width: number;
  height: number;
}

const bearer = async (sub: string) =>
  `Bearer ${await new SignJWT({ sub, role: "authenticated", aud: "authenticated" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(Math.floor(NOW.getTime() / 1000))
    .setExpirationTime(Math.floor(NOW.getTime() / 1000) + 3600)
    .sign(new TextEncoder().encode(STACK_SECRET))}`;

const make = async (house: House, who: string, month: string) =>
  execute("month_picture", { authorization: await bearer(who), via: "api" }, { houseId: house.id, month }).then(
    (r) => ({ ok: true as const, body: r.body as Picture }),
    (e: unknown) => ({ ok: false as const, problem: e as Problem }),
  );

/** Ava's house without the House Pass, with one week in mid December, every John in it done. */
async function fixture(): Promise<House> {
  const house = await makeHouse(["Ava Moss", "Ben"]);
  const week = weekWindow(DECEMBER, ZONE, 1);
  await addJohns(house.id, [{ name: "Bins" }, { name: "Bath" }], week);
  const { assignments } = await deal(house.id, week, DECEMBER);
  for (const a of assignments) {
    await admin`update public.assignments set done_at = ${new Date(DECEMBER.getTime() + DAY)}, outcome = 'done', settled_at = ${new Date(DECEMBER.getTime() + 2 * DAY)} where id = ${a.id}::uuid`;
  }
  await admin`update public.houses set pass_plan = 'trial', pass_ends_at = ${new Date(NOW.getTime() - 30 * DAY)} where id = ${house.id}::uuid`;
  return house;
}

beforeAll(async () => {
  admin = postgres(DB_URL, { max: 1, onnotice: () => {} });
  const password = randomBytes(18).toString("hex");
  await admin.unsafe(`alter role jonz_api password '${password}'`);
  const url = new URL(DB_URL);
  url.username = "jonz_api";
  url.password = password;
  pool = connect(url.toString(), 2);
  const verify = tokenVerifier({ supabaseUrl: "http://127.0.0.1:54341", jwtSecret: STACK_SECRET, currentDate: NOW });
  execute = createExecutor({ sql: pool, verify, operations: withHandlers(V1_HANDLERS).filter((o) => o.name === "month_picture"), now: () => NOW, limits: { read: 1000, write: 1000 } });
});

afterAll(async () => {
  await restoreApiRole(admin);
  await pool.end();
  await admin.end();
});

it("draws a month that's over as a PNG, for a house without the Pass", async () => {
  const house = await fixture();
  const made = await make(house, house.members[0].userId, "2026-12");
  expect(made.ok, made.ok ? "" : made.problem.message).toBe(true);
  if (!made.ok) return;
  const { image, fileName, alt, width, height } = made.body;
  expect(image.startsWith("data:image/png;base64,")).toBe(true);
  const png = Buffer.from(image.slice(image.indexOf(",") + 1), "base64");
  // The PNG's own signature, and the size it says it is in its header.
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height]);
  expect(width).toBe(1080);
  expect(height).toBeGreaterThanOrEqual(1350);
  expect(fileName).toBe("jonz-ava-moss-s-house-2026-12.png");
  expect(alt).toBe("How December went at Ava Moss's house, a bar a week for each person. 2 Johns done, 2 on time.");
});

it("waits for the month to be over, and has nothing for a month with nothing dealt", async () => {
  const house = await fixture();
  for (const month of ["2027-01", "2026-10"]) {
    const made = await make(house, house.admin.userId, month);
    expect(made.ok).toBe(false);
    if (!made.ok) expect([made.problem.code, made.problem.message]).toEqual(["rejected", "month_not_ready"]);
  }
});

it("is refused to anyone outside the house", async () => {
  const house = await fixture();
  const stranger = await make(house, randomUUID(), "2026-12");
  expect(stranger.ok).toBe(false);
  if (!stranger.ok) expect(["forbidden", "not_found"]).toContain(stranger.problem.code);
});
