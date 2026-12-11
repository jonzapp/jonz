import { expect, test, type Locator, type Page } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";
import { fromNow } from "../tests/support/clock";

// One list, one height (docs/style/lists.md, Rows; Glyn, rows one height,
// 11 Dec): the rows of a list that lead somewhere or offer a choice keep
// their words to one line on a phone 360 wide or more and on a laptop, so
// no row stands taller than the others in its list.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

/** A small Android phone's width, the narrowest the rule holds at. */
const SMALL_PHONE = 360;

/** Each row's height, by its test id, in the one list. */
async function heights(page: Page, ids: string[]): Promise<number[]> {
  return Promise.all(
    ids.map(async (id) => {
      const row: Locator = page.getByTestId(id).filter({ visible: true }).first();
      await expect(row).toBeVisible();
      return Math.round((await row.boundingBox())!.height);
    }),
  );
}

/** The rows of one list stand the same height. */
async function oneHeight(page: Page, ids: string[]) {
  const all = await heights(page, ids);
  expect(new Set(all).size, `${ids.join(", ")}: ${all.join(", ")}`).toBe(1);
}

test("House's lists, Rules' Who lives here and the guide's topics keep each list one height", async ({ browser }, info) => {
  const context = await browser.newContext();
  const { userId, houseId } = await dealtHouseInClient(context, "Ava Rows", "Flat 41", [{ name: "Bins out", preset: "bins" }]);
  made.push(userId);
  // A Stake with the Pass, so every row History and Standings can show is there.
  const { error } = await admin().from("house_rule_changes").insert({
    house_id: houseId,
    starts_at: fromNow(-60_000).toISOString(),
    timezone: "Europe/London",
    kind: "housemates",
    pocket_cap_minor: 0,
    stake_minor: 2000,
    late_forfeit_minor: 400,
    missed_forfeit_minor: 400,
    pass_plan: "founding",
    pass_ends_at: null,
    splits_pass: false,
  });
  expect(error).toBeNull();

  const page = await context.newPage();
  const own = page.viewportSize()!;
  for (const width of [own.width, SMALL_PHONE]) {
    await test.step(`${info.project.name} at ${width}`, async () => {
      await page.setViewportSize({ width, height: own.height });
      await page.goto("/house");
      // History: the Track record ("Every week since …") and the Wall.
      await oneHeight(page, ["to-record", "to-wall"]);
      // Standings' rows under everyone's weeks.
      await oneHeight(page, ["invite", "how-it-works"]);

      await page.goto("/house/rules");
      await oneHeight(page, ["kind-housemates", "kind-family"]);

      await page.goto("/house/guide");
      await oneHeight(page, ["guide-today", "guide-week", "guide-house", "guide-settings"]);
    });
  }
});
