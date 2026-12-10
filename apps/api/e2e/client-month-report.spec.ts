import { wordsFor } from "@app/core";
import { expect, test } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";

const words = wordsFor("en", "housemates");

// The monthly report's row on Settings (docs/specs/month-report.md), in the
// Expo app's web build: a new house has the Pass for its free month, so the
// row is a switch, on until you turn it off, saved for every device.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

test("Settings turns the monthly report off, and it stays off", async ({ browser }) => {
  const context = await browser.newContext();
  const { userId } = await dealtHouseInClient(context, "Ava Report", "Flat 52", [{ name: "Bins", preset: "bins" }]);
  made.push(userId);

  const page = await context.newPage();
  await page.goto("/you");
  const toggle = page.getByTestId("month-report");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("month-report-row")).toContainText(words("house.lower.monthReport"));
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect
    .poll(async () => (await admin().from("notification_prefs").select("wants_month_report").eq("user_id", userId).maybeSingle()).data?.wants_month_report)
    .toBe(false);

  await page.reload();
  await expect(page.getByTestId("month-report")).toHaveAttribute("aria-checked", "false");
});
