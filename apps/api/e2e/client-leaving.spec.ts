import { wordsFor } from "@app/core";
import { expect, test } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";

const words = wordsFor("en", "housemates");

// Leaving with Johns still to do (docs/specs/moving-on.md) in the Expo app's
// web build: the leaver's Johns pass to whoever stays, who sees them on
// Today, and the Wall says how many.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

test("a housemate who leaves passes their Johns on, and the Wall says how many", async ({ browser }) => {
  const [avaContext, benContext] = [await browser.newContext(), await browser.newContext()];
  const house = "Flat 22";
  const { userId, houseId, housemateIds, weekId } = await dealtHouseInClient(
    avaContext,
    "Ava Staying",
    house,
    [
      { name: "Bins out", preset: "bins" },
      { name: "Wipe the hob", preset: "kitchen" },
    ],
    [{ context: benContext, name: "Ben Leaving" }],
  );
  made.push(userId, ...housemateIds);
  const ben = housemateIds[0];
  // Both are Ben's, so nothing rides on the deal's own choice.
  const { error } = await admin().from("assignments").update({ user_id: ben }).eq("week_id", weekId);
  expect(error).toBeNull();

  // Ben leaves from You's Danger zone.
  const benPage = await benContext.newPage();
  await benPage.goto("/you");
  await benPage.getByTestId("you-screen").getByTestId("leave").click();
  const leaveSheet = benPage.getByTestId("leave-sheet");
  await leaveSheet.getByTestId("leave-name").fill(house);
  await leaveSheet.getByTestId("confirm").click();
  await expect(benPage).toHaveURL(/\/welcome$/);

  // Both Johns are Ava's now, each saying it came from Ben.
  const { data: johns } = await admin().from("assignments").select("name, user_id, handed_from_user_id, excused").eq("house_id", houseId).order("name");
  expect(johns).toEqual([
    { name: "Bins out", user_id: userId, handed_from_user_id: ben, excused: false },
    { name: "Wipe the hob", user_id: userId, handed_from_user_id: ben, excused: false },
  ]);

  // Ava has one of them as her Next up, and the Wall says what happened.
  const page = await avaContext.newPage();
  await page.goto("/today");
  await expect(page.getByTestId("today-screen").getByTestId("next-up-name")).toHaveText(/Bins out|Wipe the hob/);
  await page.goto("/house/wall");
  const post = page.getByTestId("wall-screen").getByTestId("wall-event").filter({ hasText: words("house.moving.movedOut", { who: "Ben" }) });
  await expect(post).toBeVisible();
  await expect(post).toContainText(words("house.moving.movingDetailWith", { what: words("house.moving.passedOn", { n: 2 }) }));
});
