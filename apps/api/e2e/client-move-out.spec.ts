import { randomUUID } from "node:crypto";

import { addDaysTo, localDate, wordsFor } from "@app/core";
import { expect, test } from "@playwright/test";
import sharp from "sharp";

import { admin, CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";
import { fromNow, rightNow } from "../tests/support/clock";

const words = wordsFor("en", "housemates");

// The move-out record (docs/specs/house-pass.md) in the Expo app's web
// build: once you've set the day you move out, Moving out offers one PDF of
// the house's record and its photos with the House Pass, and the Pass's
// locked row without it.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
const photos: string[] = [];
test.afterAll(async () => {
  if (photos.length) await admin().storage.from("proofs").remove(photos);
  for (const userId of made) {
    const { data } = await admin().storage.from("move-out-records").list(userId);
    if (data?.length) await admin().storage.from("move-out-records").remove(data.map((f) => `${userId}/${f.name}`));
  }
  await cleanUp(made);
});

/** Ava, in a house of her own with the Bath done with a photo, moving out in a fortnight. */
async function movingOut(context: Parameters<typeof dealtHouseInClient>[0], house: string) {
  const { userId, houseId, weekId } = await dealtHouseInClient(context, "Ava Moving", house, [{ name: "Clean the bath", preset: "bathroom" }]);
  made.push(userId);
  const db = admin();
  const { data: bath } = await db.from("assignments").select("id").eq("week_id", weekId).single();
  const path = `${houseId}/${bath!.id}/${randomUUID()}.jpg`;
  const jpeg = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: "#8a9aa8" } }).jpeg().toBuffer();
  const { error: upload } = await db.storage.from("proofs").upload(path, jpeg, { contentType: "image/jpeg" });
  expect(upload).toBeNull();
  photos.push(path);
  const { error: done } = await db.from("assignments").update({ done_at: fromNow(-3_600_000).toISOString(), photo_path: path }).eq("id", bath!.id);
  expect(done).toBeNull();
  const day = addDaysTo(localDate(rightNow(), "Europe/London"), 14);
  const { error: moving } = await db.from("members").update({ moving_out_on: day }).eq("house_id", houseId).eq("user_id", userId);
  expect(moving).toBeNull();
  return { userId, houseId };
}

test("with the House Pass, Moving out makes the record and opens it as a PDF", async ({ browser }) => {
  const context = await browser.newContext();
  const { userId } = await movingOut(context, "Flat 51");
  const page = await context.newPage();
  await page.goto("/you/moving");
  const section = page.getByTestId("move-out");
  await expect(section).toContainText(words("house.moveOut.about"));
  await section.getByRole("button", { name: words("house.moveOut.make") }).click();
  await expect(page.getByTestId("move-out-ready")).toHaveText(words("house.moveOut.ready", { photos: 1 }));

  // Opened from a tap of its own, in a new tab: the PDF itself, from the person's own folder. Safari's new tab
  // has no address until it loads, so the tab's own request says where it went.
  const record = (r: { url(): string }) => r.url().includes(`/files/see/move-out-records/${userId}/`);
  const [tab, asked] = await Promise.all([
    context.waitForEvent("page"),
    context.waitForEvent("request", record),
    section.getByRole("button", { name: words("house.moveOut.open") }).click(),
  ]);
  expect(asked.frame().page()).toBe(tab);
  const answer = await context.request.get(asked.url());
  expect(answer.status()).toBe(200);
  expect(answer.headers()["content-type"]).toBe("application/pdf");
  expect((await answer.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("without the House Pass, Moving out shows the Pass's locked row instead", async ({ browser }) => {
  const context = await browser.newContext();
  const { houseId } = await movingOut(context, "Flat 52");
  // Ended a day before the database's own now, so this holds whatever the date.
  const { error } = await admin().from("houses").update({ pass_plan: "trial", pass_ends_at: fromNow(-86_400_000).toISOString() }).eq("id", houseId);
  expect(error).toBeNull();
  const page = await context.newPage();
  await page.goto("/you/moving");
  const locked = page.getByTestId("move-out-locked");
  await expect(locked).toContainText(words("house.pass.locked", { feature: words("house.moveOut.feature") }));
  await expect(page.getByTestId("move-out")).toHaveCount(0);
  await locked.getByText(words("house.pass.unlock")).click();
  await expect(page).toHaveURL(/\/house\/pass$/);
});
