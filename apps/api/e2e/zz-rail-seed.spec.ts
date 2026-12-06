// Scratch: a lived-in house for the House page redesign mock-ups. Never committed.
import { writeFileSync } from "node:fs";
import { weekIndex, weekWindow } from "@app/core";
import { test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { admin, CLIENT_URL, signInToClient } from "./auth";
import { dealWeek } from "../lib/engine/deal-week";
import { loadHouse } from "../lib/engine/shared";
import { tickHouse } from "../lib/engine/tick";

test.use({ baseURL: CLIENT_URL });
test.setTimeout(900_000);
const WEEK = 7 * 86400_000;
const WEEKS = 9;

async function signedIn(email: string) {
  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: "e2e-not-a-secret-password" });
  if (error) throw error;
  return c;
}

test("seed", async ({ browser }) => {
  const db = admin();
  const names = ["Alex Reed", "Sam Lee", "Priya Lal", "Jo Marsh"];
  const ids: string[] = [];
  const clients = [];
  for (const n of names) {
    const ctx = await browser.newContext();
    const id = await signInToClient(ctx, n);
    ids.push(id);
    const { data } = await db.auth.admin.getUserById(id);
    clients.push(await signedIn(data.user!.email!));
    await ctx.close();
  }
  const { data: houseId, error } = await clients[0].rpc("create_house", { p_name: "Maple Road", p_timezone: "Europe/London", p_currency: "GBP", p_week_starts: 1 });
  if (error) throw error;
  const { data: codeRow } = await db.from("houses").select("join_code").eq("id", houseId).single();
  for (const c of clients.slice(1)) {
    const r = await c.rpc("join_house", { p_code: codeRow!.join_code });
    if (r.error) throw r.error;
  }
  const now = new Date();
  const start = new Date(now.getTime() - (WEEKS + 1) * WEEK);
  let r: any = await db.from("houses").update({ created_at: start.toISOString(), pass_plan: "yearly", pass_ends_at: new Date(now.getTime() + 200 * 86400_000).toISOString() }).eq("id", houseId);
  if (r.error) console.log("house", r.error.message);
  r = await db.from("members").update({ joined_at: start.toISOString() }).eq("house_id", houseId);
  console.log("kinds", JSON.stringify((await db.from("john_kinds").select("preset").eq("house_id", houseId)).data));
  if (r.error) console.log("members", r.error.message);
  const firstWeek = weekWindow(new Date(now.getTime() - WEEKS * WEEK), "Europe/London", 1);
  const johns = [
    { name: "Wipe the hob", category: "kitchen", due_dow: 2, due_time: "20:00" },
    { name: "Bins and recycling out", category: "bins", due_dow: 3, due_time: "19:00" },
    { name: "Water the plants", due_dow: 4 },
    { name: "Kitchen deep clean", category: "kitchen", points: 4, due_dow: 6 },
    { name: "Vacuum the stairs", category: "floors", due_dow: 5 },
    { name: "Bathroom clean", category: "bathroom", points: 3, due_dow: 6 },
    { name: "Mop the floors", category: "floors", due_dow: 7 },
    { name: "Big shop", category: "errands", points: 3, due_dow: 6, due_time: "12:00" },
    { name: "Clean the windows", due_dow: 7, every_weeks: 2 },
    { name: "Empty the dishwasher", category: "kitchen", points: 1, due_dow: 1, due_time: "22:00" },
    { name: "Clear the fridge", category: "kitchen", due_dow: 7, due_time: "18:00" },
  ];
  const { data: kinds } = await db.from("john_kinds").select("id, preset").eq("house_id", houseId);
  const kindOf = (c?: string) => (c ? kinds?.find((k) => k.preset === c)?.id ?? null : null);
  r = await db.from("johns").insert(johns.map(({ category, ...j }: any) => ({ house_id: houseId, john_kind_id: kindOf(category), points: 2, needs_photo: false, kind: "day", keep_day: true, pay_minor: 0, due_dow: 7, due_time: "21:00", every_weeks: 1, anchor_week: weekIndex(firstWeek.startsOn), created_at: start.toISOString(), ...j })));
  if (r.error) throw r.error;
  for (let w = WEEKS; w >= 1; w--) {
    const at = new Date(now.getTime() - w * WEEK);
    const week = weekWindow(at, "Europe/London", 1);
    const dealAt = new Date(new Date(week.startsAt ?? week.startsOn).getTime() + 3600_000);
    if (w === WEEKS) {
      const { house, members } = await loadHouse(db, houseId);
      const d = await dealWeek(db, house, members, week, dealAt, false);
      if (!d.weekId) throw new Error("nothing dealt");
      await db.from("houses").update({ first_dealt_at: dealAt.toISOString() }).eq("id", houseId);
    } else {
      await tickHouse(db, houseId, dealAt);
    }
    const { data: wk } = await db.from("weeks").select("id").eq("house_id", houseId).eq("starts_on", week.startsOn).single();
    const { data: rows } = await db.from("assignments").select("id, user_id, due_at, name, points").eq("week_id", wk!.id).order("name");
    let k = 0;
    for (const a of rows ?? []) {
      if (!a.due_at) continue;
      k++;
      const who = ids.indexOf(a.user_id);
      const due = new Date(a.due_at).getTime();
      const dice = (k * 7 + w * 3 + who * 5) % 11;
      let done: number | null = due - (3 + dice) * 3600_000;
      if (who === 3 && dice < 4) done = null; // Jo misses some
      else if (who === 2 && dice < 3) done = due + 5 * 3600_000; // Priya is late now and then
      else if (dice === 0) done = due + 2 * 3600_000;
      if (done) {
        const at2 = new Date(done).toISOString();
        await db.from("assignments").update({ done_at: at2 }).eq("id", a.id);
        await db.from("events").insert({ house_id: houseId, kind: "done", user_id: a.user_id, assignment_id: a.id, data: { name: a.name, points: a.points, photo: false }, created_at: at2 });
      }
    }
    const end = new Date(new Date(week.startsAt ?? week.startsOn).getTime() + WEEK + 30 * 3600_000);
    if (end.getTime() < now.getTime()) await tickHouse(db, houseId, end);
  }
  const sum = await tickHouse(db, houseId, now);
  console.log("tick", JSON.stringify(sum));
  // This week: Alex has ticked one, Sam one.
  const { data: wk } = await db.from("weeks").select("id").eq("house_id", houseId).order("starts_on", { ascending: false }).limit(1).single();
  const { data: rows } = await db.from("assignments").select("id, name, user_id, due_at, done_at").eq("week_id", wk!.id).order("due_at");
  console.log("this week", JSON.stringify((rows ?? []).map((x) => [x.name, names[ids.indexOf(x.user_id)], x.due_at, x.done_at])));
  const day = (d: number) => new Date(now.getTime() + d * 86400_000).toISOString().slice(0, 10);
  r = await db.from("away_periods").insert({ house_id: houseId, user_id: ids[3], starts_on: day(5), ends_on: day(12), note: "Lisbon" });
  if (r.error) console.log("away", r.error.message);
  const { data: group, error: gErr } = await db.from("groups").insert({ house_id: houseId, name: "Upstairs bathroom" }).select("id").single();
  if (gErr) console.log("group", gErr.message);
  if (group) {
    await db.from("group_members").insert([{ group_id: group.id, house_id: houseId, user_id: ids[0] }, { group_id: group.id, house_id: houseId, user_id: ids[1] }]);
    await db.from("johns").update({ group_id: group.id }).eq("house_id", houseId).eq("name", "Bathroom clean");
  }
  await db.from("members").update({ role: "admin" }).eq("house_id", houseId).eq("user_id", ids[2]);
  writeFileSync("/tmp/rail/ids.json", JSON.stringify({ houseId, ids, names, code: codeRow!.join_code }, null, 1));
});
