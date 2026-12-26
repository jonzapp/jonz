import { wordsFor } from "@app/core";
import { expect, test } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";

const words = wordsFor("en", "housemates");

// Someone whose reminders are off (docs/specs/week-email.md), in the Expo
// app's web build: an iPhone's browser shows the way to the home screen,
// where they work, and the weekly email's own link stops it.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

/** An iPhone's browser as it is outside its home screen: no Push API and no notifications. */
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";

test("an iPhone's browser gets the home screen's steps, on Today and on Settings", async ({ browser }) => {
  const context = await browser.newContext({ userAgent: IPHONE });
  await context.addInitScript(() => {
    delete (window as { PushManager?: unknown }).PushManager;
    delete (window as { Notification?: unknown }).Notification;
  });
  const { userId } = await dealtHouseInClient(context, "Ava Phone", "Flat 54", [{ name: "Bins", preset: "bins" }]);
  made.push(userId);
  // The sign-in says they've answered Today's offer: not yet.
  const { error } = await admin().from("account_settings").update({ settings: { tourOfferAnswered: true } }).eq("user_id", userId);
  expect(error).toBeNull();

  const page = await context.newPage();
  await page.goto("/today");
  const offer = page.getByTestId("reminder-offer");
  await expect(offer).toContainText(words("house.reminders.homeBody", { device: "iPhone" }));
  await offer.getByTestId("reminder-offer-how").click();
  const sheet = page.getByTestId("home-screen-sheet");
  await expect(sheet).toContainText(words("house.reminders.homeAdd"));
  await sheet.getByTestId("sheet-close").click();
  await expect(sheet).toBeHidden();
  // Seeing the steps isn't an answer; Not now is.
  await offer.getByTestId("reminder-offer-no").click();
  await expect(offer).toHaveCount(0);

  await page.goto("/you");
  await page.getByTestId("to-reminders").click();
  await expect(page.getByTestId("reminders-sheet").getByTestId("home-screen-steps")).toContainText(words("house.reminders.homeShare"));
});

test("Stop this email opens Settings with the weekly email turned off", async ({ browser }) => {
  const context = await browser.newContext();
  const { userId } = await dealtHouseInClient(context, "Ava Weekly", "Flat 53", [{ name: "Bins", preset: "bins" }]);
  made.push(userId);

  const page = await context.newPage();
  await page.goto("/you?stop=week-email");
  await expect(page.getByText(words("house.lower.weekEmailStopped"))).toBeVisible();
  await expect(page.getByTestId("week-email")).toHaveAttribute("aria-checked", "false");
  await expect(page).toHaveURL(/\/you$/);
  await expect
    .poll(async () => (await admin().from("notification_prefs").select("wants_week_email").eq("user_id", userId).maybeSingle()).data?.wants_week_email)
    .toBe(false);

  // On again from its switch, and it stays on.
  await page.getByTestId("week-email").click();
  await expect(page.getByTestId("week-email")).toHaveAttribute("aria-checked", "true");
  await expect
    .poll(async () => (await admin().from("notification_prefs").select("wants_week_email").eq("user_id", userId).maybeSingle()).data?.wants_week_email)
    .toBe(true);
  await page.reload();
  await expect(page.getByTestId("week-email")).toHaveAttribute("aria-checked", "true");
});
