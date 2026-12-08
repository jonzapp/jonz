import { wordsFor } from "@app/core";
import { expect, test, type Page } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";

const words = wordsFor("en", "housemates");

// On-call Johns in the Expo app's web build: a Done it counts once, taking
// it back leaves nothing to do, and a flag comes down only at the hands of
// whoever raised it (or an admin), never whoever has it.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

async function flagsOf(houseId: string) {
  const { data } = await admin().from("assignments").select("id, done_at").eq("house_id", houseId).not("flagged_at", "is", null);
  return data!;
}

function onCall(page: Page) {
  return page.getByTestId("today-screen").getByTestId("on-call");
}

test("Done it counts once, and Undo takes the flag with it", async ({ context, page }) => {
  const { userId, houseId } = await dealtHouseInClient(context, "Gus OnCall", "Flat 14", [
    { name: "Clean the bath", preset: "bathroom" },
    { name: "Dishwasher empty", preset: "kitchen", onCall: true },
  ]);
  made.push(userId);

  await page.goto("/today");
  const section = onCall(page);
  await section.getByTestId("on-call-done").click();

  // Done, and no button to say it again.
  await expect(section.getByTestId("on-call-done-it")).toBeVisible();
  await expect(section.getByTestId("on-call-done")).toHaveCount(0);
  const toast = page.getByTestId("toast");
  await expect(toast).toContainText(words('wall.history.doneIt'));
  expect(await flagsOf(houseId)).toHaveLength(1);

  // The toast's Undo: the flag goes too, so nothing is left to do.
  await toast.getByRole("button", { name: words('wall.history.undo') }).click();
  await expect(section.getByTestId("on-call-done")).toBeVisible();
  await expect(section.getByTestId("on-call-flagged")).toHaveCount(0);
  await expect.poll(() => flagsOf(houseId)).toEqual([]);

  // From the John's sheet, the same.
  await section.getByTestId("on-call-done").click();
  await section.getByTestId("on-call-done-it").click();
  await page.getByTestId("john-sheet-body").getByRole("button", { name: words('john.row.undo'), exact: true }).click();
  await expect(section.getByTestId("on-call-done")).toBeVisible();
  await expect(section.getByTestId("on-call-flagged")).toHaveCount(0);
  await expect.poll(() => flagsOf(houseId)).toEqual([]);
});

test("whoever raised a flag can take it down; whoever has it can't", async ({ browser, context, page }) => {
  const samContext = await browser.newContext({ baseURL: CLIENT_URL, viewport: page.viewportSize() ?? undefined });
  const { userId, houseId, housemateIds } = await dealtHouseInClient(
    context,
    "Hal OnCall",
    "Flat 15",
    [
      { name: "Clean the bath", preset: "bathroom" },
      { name: "Dishwasher empty", preset: "kitchen", onCall: true },
    ],
    [{ context: samContext, name: "Sam OnCall" }],
  );
  made.push(userId, ...housemateIds);
  const [samId] = housemateIds;
  const db = admin();
  // Hal on call and not an admin, so only Sam (or an admin) can take Sam's flag down.
  const { data: week } = await db.from("weeks").select("id").eq("house_id", houseId).single();
  await db.from("on_call_picks").update({ user_id: userId }).eq("week_id", week!.id);
  await db.from("members").update({ role: "admin" }).eq("house_id", houseId).eq("user_id", samId);
  await db.from("members").update({ role: "member" }).eq("house_id", houseId).eq("user_id", userId);

  // Sam says it needs doing.
  const sam = await samContext.newPage();
  await sam.goto("/today");
  await onCall(sam).getByTestId("on-call-flag").click();
  await expect(onCall(sam).getByTestId("on-call-flagged")).toBeVisible();

  // Hal has it, and is told who can take it down.
  await page.goto("/today");
  await onCall(page).getByTestId("on-call-flagged").click();
  const halSheet = page.getByTestId("john-sheet-body");
  await expect(halSheet.getByTestId("flag-who-can-remove")).toContainText(words("today.onCall.onlyRaiser", { name: "Sam" }));
  await expect(halSheet.getByTestId("remove-flag")).toHaveCount(0);

  // Sam takes it down.
  await onCall(sam).getByTestId("on-call-flagged").click();
  await sam.getByTestId("john-sheet-body").getByTestId("remove-flag").click();
  await expect(sam.getByTestId("toast")).toContainText(words('today.onCall.removed'));
  await expect(onCall(sam).getByTestId("on-call-flag")).toBeVisible();
  await expect.poll(() => flagsOf(houseId)).toEqual([]);
  await samContext.close();
});

test("the Track record gives On call one row a week, whose sheet adds the times nobody marked", async ({ context, page }) => {
  const { userId, houseId } = await dealtHouseInClient(context, "Ida OnCall", "Flat 16", [
    { name: "Clean the bath", preset: "bathroom" },
    { name: "Dishwasher empty", preset: "kitchen", onCall: true },
  ]);
  made.push(userId);

  // Done it once on Today.
  await page.goto("/today");
  await onCall(page).getByTestId("on-call-done").click();
  await expect(onCall(page).getByTestId("on-call-done-it")).toBeVisible();

  // One row on the Track record for it, not a row for each time.
  await page.goto("/week/record?span=week");
  const week = page.getByTestId("record-screen").getByTestId("record-week");
  const row = week.getByTestId("on-call-row");
  await expect(row).toContainText("Dishwasher empty");
  await expect(row).toContainText("You’re on call, 1 done");

  // Its sheet lists each time, and adds two more.
  await row.click();
  const sheet = page.getByTestId("john-sheet-body").filter({ visible: true });
  await expect(sheet.getByTestId("on-call-turns")).toContainText("Each time it was needed (1)");
  await sheet.getByRole("button", { name: "More: How many" }).click();
  await sheet.getByRole("button", { name: "Add 2 times" }).click();
  await expect(sheet.getByTestId("on-call-turn")).toHaveCount(3);
  await expect(sheet.getByTestId("on-call-turn").filter({ hasText: words("week.record.onCall.added") })).toHaveCount(2);
  await expect.poll(async () => (await flagsOf(houseId)).filter((f) => f.done_at !== null).length).toBe(3);

  // A time opens its own sheet, whose Undo takes it back, flag and all.
  await sheet.getByTestId("on-call-turn").filter({ hasText: words("week.record.onCall.added") }).first().click();
  await page.getByTestId("john-sheet-body").filter({ visible: true }).getByRole("button", { name: words("john.row.undo"), exact: true }).click();
  await expect.poll(async () => (await flagsOf(houseId)).length).toBe(2);
  // The time gone, its sheet puts itself away.
  await expect(page.getByTestId("john-sheet-body").filter({ visible: true })).toHaveCount(0);
  await expect(row).toContainText("You’re on call, 2 done");
});
