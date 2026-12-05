import { wordsFor } from "@app/core";
import { expect, test } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";

const words = wordsFor("en", "housemates");

// Standings in the Expo app's web build: a tick counts at once on House's
// one list, and each housemate's row opens their page, with their record
// and streak.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

test("a tick counts on Standings at once, and each row opens that housemate's page", async ({ browser }) => {
  const avaContext = await browser.newContext();
  const benContext = await browser.newContext();
  const { userId, houseId, housemateIds } = await dealtHouseInClient(
    avaContext,
    "Ava Table",
    "Flat 40",
    [
      { name: "Bins out", preset: "bins" },
      { name: "Wipe the hob", preset: "kitchen" },
    ],
    [{ context: benContext, name: "Ben Table" }],
  );
  made.push(userId, ...housemateIds);
  const { data: mine } = await admin().from("assignments").select("name, points").eq("house_id", houseId).eq("user_id", userId);

  // Ava's one John is her Next up.
  const ava = await avaContext.newPage();
  await ava.goto("/today");
  const today = ava.getByTestId("today-screen");
  await expect(today.getByTestId("next-up-name")).toHaveText(mine![0].name);
  await today.getByTestId("next-up").getByRole("button", { name: words('john.row.markDone'), exact: true }).click();
  await expect(today.getByRole("img", { name: words('today.nextUp.stateLabel.checking') })).toBeVisible();

  // Standings are on House: one list, each housemate's last weeks, best on
  // time first. Ava's tick counts at once, as on Today: 1 on time.
  await ava.getByRole("tab", { name: words('common.section.house') }).click();
  await expect(ava).toHaveURL(/\/house$/);
  const table = ava.getByTestId("house-screen").getByTestId("house-table");
  await expect(table.getByRole("heading", { name: words('house.page.table') })).toBeVisible();
  const standings = table.getByTestId("record-row");
  await expect(standings).toHaveCount(2);
  await expect(standings.first()).toContainText(words('house.page.you'));
  await expect(standings.first()).toContainText(words('week.record.counts.onTime', { n: 1 }));
  await expect(standings.nth(1)).toContainText("Ben");
  // No week or month menu: the order is the place.
  await expect(table.getByTestId("table-span")).toHaveCount(0);

  // Ben's row opens his page: his record as Standings has it, the way to his whole Track record, and his streak.
  await standings.filter({ hasText: "Ben" }).click();
  await expect(ava).toHaveURL(new RegExp(`/house/people/${housemateIds[0]}$`));
  const person = ava.getByTestId("person-screen");
  await expect(person.getByTestId("person-record").getByTestId("record-row")).toContainText("Ben Table");
  await expect(person.getByTestId("person-to-record")).toBeVisible();
  await expect(person.getByTestId("person-share")).toHaveCount(0);
  await expect(person.getByTestId("person-perks")).toContainText(words('people.person.noStreak'));
});
