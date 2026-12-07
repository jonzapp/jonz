import { weekIndex, weekWindow, wordsFor } from "@app/core";
import { expect, test } from "@playwright/test";

import { rightNow } from "../tests/support/clock";
import { admin, CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";

const words = wordsFor("en", "housemates");

// The Track record as one view (Glyn, 7 Dec 2026) in the Expo app's web
// build: the span's Johns under everyone's bars, each opening its sheet,
// and a name tapped picking that person, their Johns alone.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

test("the Track record lists the span's Johns, each opening its sheet, and a name picks that person", async ({ browser }) => {
  const avaContext = await browser.newContext();
  const benContext = await browser.newContext();
  const { userId: ava, housemateIds } = await dealtHouseInClient(
    avaContext,
    "Ava Record",
    "Flat 61",
    [
      { name: "Bins out", preset: "bins" },
      { name: "Wipe the hob", preset: "kitchen" },
      { name: "Clean the bathroom", preset: "bathroom" },
      { name: "Vacuum the stairs", preset: "floors" },
    ],
    [{ context: benContext, name: "Ben Record" }],
  );
  const ben = housemateIds[0];
  made.push(ava, ben);
  const page = await avaContext.newPage();

  await page.goto("/week/record?span=week");
  const screen = page.getByTestId("record-screen");
  const johns = screen.getByTestId("record-johns");
  await expect(johns).toContainText(words("week.record.johnsThisWeek"));
  // This week, every John dealt: a row each on a phone, Week's table beside the breakdown on a laptop.
  const week = johns.getByTestId("record-week");
  await expect(week).toHaveCount(1);
  await expect(week).toContainText(words("week.record.thisWeek"));
  for (const name of ["Bins out", "Wipe the hob", "Clean the bathroom", "Vacuum the stairs"]) await expect(week).toContainText(name);

  // A John opens its sheet, as on Week.
  await week.getByText("Bins out", { exact: true }).click();
  await expect(page.getByTestId("john-sheet-body").filter({ visible: true })).toContainText("Bins out");
  await page.getByRole("button", { name: words("common.shell.close") }).filter({ visible: true }).last().click();
  await expect(page.getByTestId("john-sheet-body").filter({ visible: true })).toHaveCount(0);

  // Ben's name picks him: his row is marked, where his points come from shows, and only his Johns.
  const benRow = screen.getByTestId("record-grid").getByTestId("record-row").filter({ hasText: "Ben" });
  await benRow.click();
  await expect(page).toHaveURL(new RegExp(`[?&]who=${ben}`));
  await expect(benRow).toHaveAttribute("aria-current", "true");
  await expect(screen.getByTestId("record-breakdown").filter({ visible: true })).toContainText("Ben Record");
  const rows = johns.locator('[data-testid="record-john"], [data-testid="week-row"]').filter({ visible: true });
  const shown = await rows.count();
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(4);
  for (const text of await rows.allTextContents()) expect(text).toContain("Ben");

  // Tapping him again shows everyone.
  await benRow.click();
  await expect(page).not.toHaveURL(/who=/);
  await expect(rows).toHaveCount(4);
});

// A John nobody was dealt (claims.md, part 4): it folds at its week's foot,
// opens its sheet, and saying you did it counts as its next turn; with none
// dealt yet it's yours this week, done early, and leaves the fold.
test("a John nobody was dealt this week folds at its foot, and saying you did it makes it yours, done early", async ({ browser }) => {
  const context = await browser.newContext();
  const { userId: cal, houseId } = await dealtHouseInClient(context, "Cal Record", "Flat 62", [{ name: "Bins out", preset: "bins" }]);
  made.push(cal);
  // Put on the list after the deal: nobody was dealt it this week.
  const startsOn = weekWindow(rightNow(), "Europe/London", 1).startsOn;
  const { error } = await admin()
    .from("johns")
    .insert({ house_id: houseId, name: "Clean the oven", points: 2, every_weeks: 1, anchor_week: weekIndex(startsOn), due_weekday: 7, due_time: "21:00" });
  if (error) throw error;
  const page = await context.newPage();

  await page.goto("/week/record?span=week");
  const week = page.getByTestId("record-screen").getByTestId("record-week");
  const fold = week.getByTestId("undealt-fold");
  await expect(fold).toContainText(words("week.record.undealt", { thisWeek: true, n: 1 }));
  await fold.click();
  await week.getByTestId("undealt-row").filter({ hasText: "Clean the oven" }).click();

  const sheet = page.getByTestId("john-sheet-body").filter({ visible: true });
  await expect(sheet).toContainText(words("john.undealt.when", { thisWeek: true, range: "" }).trim());
  await expect(sheet.getByTestId("undealt-body")).toContainText(words("john.undealt.early", { thisWeek: true, points: "2 pts" }));
  await sheet.getByTestId("undealt-done").click();

  // The sheet moves on to the turn it counted as: Cal's, done, this week.
  await expect(sheet.getByTestId("undealt-body")).toHaveCount(0);
  await expect(sheet).toContainText("Clean the oven");
  await expect(page.getByTestId("john-sheet-when").filter({ visible: true })).not.toContainText(words("john.undealt.when", { thisWeek: true, range: "" }).trim());
  await page.getByRole("button", { name: words("common.shell.close") }).filter({ visible: true }).last().click();
  await expect(fold).toHaveCount(0);
  await expect(week).toContainText("Clean the oven");
});
