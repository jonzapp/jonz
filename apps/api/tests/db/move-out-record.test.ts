// The move-out record (docs/specs/house-pass.md, "Move-out record") against
// the real stack: made as the person moving out, with the House Pass, from
// the house's record and the photos in `proofs`, kept in the private
// `move-out-records` bucket, and opened through /files/see as a PDF.
//
// The executor runs on a pretend clock. Storage checks tokens by the real
// clock, so they're issued in 2020 and last to 2100.

import { randomBytes, randomUUID } from "node:crypto";

import { weekWindow } from "@app/core";
import { connect, createExecutor, Problem, tokenVerifier, type Executor, type Sql } from "@app/server";
import { SignJWT } from "jose";
import postgres from "postgres";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it } from "vitest";
import { withHandlers } from "v1";

import { GET } from "@/app/files/[what]/[bucket]/[...path]/route";
import { RECORDS_BUCKET } from "@/lib/files";
import { V1_HANDLERS } from "@/lib/v1/handlers";
import { adminClient } from "@/tests/support/clients";
import { addJohns, deal, makeHouse, ZONE, type House } from "@/tests/support/factories";
import { restoreApiRole } from "../support/api-role";

const DB_URL = process.env.DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54342/postgres";
const STACK_SECRET = process.env.SUPABASE_JWT_SECRET ?? "super-secret-jwt-token-with-at-least-32-characters-long";
const ISSUED = Date.UTC(2020, 0, 1) / 1000;
const EXPIRES = Date.UTC(2100, 0, 1) / 1000;
const NOW = new Date(Date.UTC(2027, 0, 6, 9, 30, 0)); // pretend clock, a Wednesday
const DAY = 86_400_000;

let admin: Sql;
let pool: Sql;
let execute: Executor;
/** Photos put in `proofs`, and the people whose records were kept, all taken back out at the end: the house's own rows go after each test. */
const photos: string[] = [];
const people: string[] = [];

const bearer = async (sub: string) =>
  `Bearer ${await new SignJWT({ sub, role: "authenticated", aud: "authenticated" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(ISSUED)
    .setExpirationTime(EXPIRES)
    .sign(new TextEncoder().encode(STACK_SECRET))}`;

const make = async (house: House, who: string) =>
  execute("move_out_record", { authorization: await bearer(who), via: "api" }, { houseId: house.id }).then(
    (r) => ({ ok: true as const, body: r.body as { url: string; photos: number; johns: number } }),
    (e: unknown) => ({ ok: false as const, problem: e as Problem }),
  );

async function setPass(house: House, has: boolean) {
  if (has) await admin`update public.houses set pass_plan = 'yearly', pass_ends_at = ${new Date(NOW.getTime() + 30 * DAY)} where id = ${house.id}::uuid`;
  else await admin`update public.houses set pass_plan = 'trial', pass_ends_at = ${new Date(NOW.getTime() - DAY)} where id = ${house.id}::uuid`;
}

/** Ava moved in a month ago and moves out at the end of January; this week's John of hers was done with a photo. */
async function fixture(): Promise<House> {
  const house = await makeHouse(["Ava", "Ben"]);
  const week = weekWindow(NOW, ZONE, 1);
  await addJohns(house.id, [{ name: "Bins" }, { name: "Bath" }], week);
  const { assignments } = await deal(house.id, week, NOW);
  const mine = assignments.find((a) => a.user_id === house.admin.userId)!;
  const path = `${house.id}/${mine.id}/${randomUUID()}.jpg`;
  const jpeg = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: "#7a8b99" } }).jpeg().toBuffer();
  const { error } = await adminClient().storage.from("proofs").upload(path, jpeg, { contentType: "image/jpeg" });
  if (error) throw error;
  photos.push(path);
  await admin`update public.assignments set done_at = ${new Date(NOW.getTime() - 3_600_000)}, photo_path = ${path} where id = ${mine.id}::uuid`;
  await admin`update public.members set joined_at = ${new Date(NOW.getTime() - 30 * DAY)}, moving_out_on = '2027-01-31' where house_id = ${house.id}::uuid and user_id = ${house.admin.userId}::uuid`;
  await setPass(house, true);
  people.push(...house.everyone.map((a) => a.userId));
  return house;
}

/** Opens a record's link the way a browser does: through the site's /files route. */
async function open(url: string) {
  const { pathname } = new URL(url);
  const [, , what, bucket, ...path] = pathname.split("/").map(decodeURIComponent);
  return GET(new Request(url), { params: Promise.resolve({ what, bucket, path }) });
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
  execute = createExecutor({ sql: pool, verify, operations: withHandlers(V1_HANDLERS).filter((o) => o.name === "move_out_record"), now: () => NOW, limits: { read: 1000, write: 1000 } });

});

afterAll(async () => {
  if (photos.length) await adminClient().storage.from("proofs").remove(photos);
  const records = adminClient().storage.from(RECORDS_BUCKET);
  for (const userId of people) {
    const { data } = await records.list(userId);
    if (data?.length) await records.remove(data.map((f) => `${userId}/${f.name}`));
  }
  await restoreApiRole(admin);
  await pool.end();
  await admin.end();
});

it("makes the record as the person moving out, keeps it in their own folder, and opens as a PDF through /files", async () => {
  const house = await fixture();
  const made = await make(house, house.admin.userId);
  expect(made.ok, made.ok ? "" : made.problem.message).toBe(true);
  if (!made.ok) return;
  expect(made.body).toMatchObject({ photos: 1, johns: 1 });
  expect(made.body.url).toMatch(new RegExp(`/files/see/${RECORDS_BUCKET}/${house.admin.userId}/[0-9a-f-]{36}\\.pdf\\?token=`));
  const answer = await open(made.body.url);
  if (answer.status !== 200) throw new Error(`opened with ${answer.status}`);
  expect(answer.status).toBe(200);
  expect(answer.headers.get("content-type")).toBe("application/pdf");
  expect(answer.headers.get("content-disposition")).toBe('inline; filename="move-out-record.pdf"');
  const pdf = Buffer.from(await answer.arrayBuffer());
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  // A4 for a house that pays in pounds, with the photo on it.
  expect(pdf.toString("latin1")).toMatch(/\/MediaBox \[0 0 595\.28 841\.89\]/);
  expect(pdf.toString("latin1")).toMatch(/\/Subtype \/Image/);
});

it("lets a housemate make their own, with what they may see of the same house", async () => {
  const house = await fixture();
  const made = await make(house, house.members[0].userId);
  expect(made.ok, made.ok ? "" : made.problem.message).toBe(true);
  if (made.ok) expect(made.body.url).toContain(`/${house.members[0].userId}/`);
});

it("is refused without the House Pass, and to anyone outside the house", async () => {
  const house = await fixture();
  await setPass(house, false);
  const locked = await make(house, house.admin.userId);
  expect(locked.ok).toBe(false);
  if (!locked.ok) expect(locked.problem.code).toBe("pass_required");
  await setPass(house, true);
  const stranger = await make(house, randomUUID());
  expect(stranger.ok).toBe(false);
  if (!stranger.ok) expect(["forbidden", "not_found"]).toContain(stranger.problem.code);
});
