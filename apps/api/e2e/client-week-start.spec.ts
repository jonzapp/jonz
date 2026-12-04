import { wordsFor } from "@app/core";
import { expect, test } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";

const words = wordsFor("en", "housemates");

// Changing the day the week starts on (docs/specs/steady-weeks.md) in the
// Expo app's web build: with a week running the new day waits, Rules says
// so before and after saving, and the week in hand stays as it was dealt.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

test("a new day for the week to start on waits for the week in hand, and Rules says so", async ({ context, page }) => {
  const { userId, houseId } = await dealtHouseInClient(context, "Wren Weekstart", "Flat 21", [{ name: "Bins out", preset: "bins" }]);
  made.push(userId);

  await page.goto("/house/rules");
  await page.getByTestId("edit-rules").first().click();
  const day = page.getByRole("button", { name: new RegExp(`^${words("house.rules.weekStarts")}, `) }).first();
  await expect(day).toContainText("Monday");
  await expect(page.getByTestId("week-start-waits")).toHaveCount(0);
  await day.click();
  await page.getByRole("radio", { name: "Thursday" }).click();
  await expect(page.getByTestId("week-start-waits").first()).toHaveText(words("house.rules.weekStartsWaits", { day: "Thursday" }));
  await page.getByTestId("save-rules").first().click();
  await expect(page.getByTestId("rules-house").first()).toBeHidden();

  // The house keeps Monday for now, and Thursday is named after it.
  const panel = page.getByTestId("rules-panel").first();
  await expect(panel).toContainText(`${words("house.setup.weekStarts")}${words("house.setup.about.weekStarts")}Monday, London time`);
  await expect(panel).toContainText(`${words("house.setup.weekStartsNext")}Thursday`);
  const { data: house } = await admin().from("houses").select("week_starts, next_week_starts").eq("id", houseId).single();
  expect(house).toEqual({ week_starts: 1, next_week_starts: 4 });

  // The week in hand is as it was dealt: one week, its John still on Today.
  const { data: weeks } = await admin().from("weeks").select("id").eq("house_id", houseId);
  expect(weeks).toHaveLength(1);
  await page.goto("/today");
  await expect(page.getByTestId("today-screen").getByTestId("next-up-name")).toHaveText("Bins out");

  // The form opens on Thursday, and picking Monday again drops the change.
  await page.goto("/house/rules");
  await page.getByTestId("edit-rules").first().click();
  await expect(day).toContainText("Thursday");
  await day.click();
  await page.getByRole("radio", { name: "Monday" }).click();
  await expect(page.getByTestId("week-start-waits")).toHaveCount(0);
  await page.getByTestId("save-rules").first().click();
  await expect(page.getByTestId("rules-house").first()).toBeHidden();
  await expect(page.getByTestId("rules-panel").first()).not.toContainText(words("house.setup.weekStartsNext"));
  const { data: after } = await admin().from("houses").select("week_starts, next_week_starts").eq("id", houseId).single();
  expect(after).toEqual({ week_starts: 1, next_week_starts: null });
});
