import { wordsFor } from "@app/core";
import { expect, test } from "@playwright/test";

import { CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";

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
