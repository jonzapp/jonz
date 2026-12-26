import { wordsFor } from "@app/core";
import { expect, test, type Page } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, dealtHouseInClient, settingsOf, signInToClient } from "./auth";

const words = wordsFor("en", "housemates");

// Someone who takes an invite after the week was dealt: the invite says what
// Jonz is and what a John is, and Today says when their first Johns come and
// what to do until then, instead of an empty week (the review by the app's
// goals, 26 Dec 2026). Whoever has had Johns keeps the plain card.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

const today = (page: Page) => page.getByTestId("today-screen");
/** Whether a step's box is ticked, as a screen reader hears it. */
const box = (page: Page, step: string, state: "open" | "done") =>
  today(page).getByTestId(step).getByLabel(words(`today.nextUp.stateLabel.${state}`), { exact: true });

test("joining after the week's deal says when your first Johns come, and three things to do until then", async ({ context, page: joiner, browser }) => {
  const theirs = await browser.newContext();
  const { userId, houseId } = await dealtHouseInClient(theirs, "Dealt Already", "First Days House", [{ name: "Bins out", preset: "bins" }]);
  made.push(userId);
  const { data: house } = await admin().from("houses").select("join_code").eq("id", houseId).single();

  const joinerId = await signInToClient(context, "New Joiner");
  made.push(joinerId);
  await joiner.goto(`/join/${house!.join_code}`);
  await expect(joiner.getByText(words("door.join.what"))).toBeVisible();
  await expect(joiner.getByTestId("join-lives")).toHaveText(words("door.join.livesHere", { people: 1 }));
  await joiner.getByTestId("join-house").click();
  await expect(joiner).toHaveURL(/\/today$/);

  // The day they come, in the plain card's place, and the tour's offer is a step in it rather than a card over it.
  const card = today(joiner).getByTestId("next-up");
  await expect(card).toContainText(/Your first Johns come (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2}/);
  await expect(card).not.toContainText(words("today.nextUp.nothingYours"));
  await expect(joiner.getByTestId("tour-offer")).toHaveCount(0);
  await expect(box(joiner, "first-look", "open")).toBeVisible();

  // Looking round is Today's tour; ending it ticks the step, for good.
  await card.getByTestId("first-look").click();
  await expect(joiner.getByTestId("tour-card")).toBeVisible();
  await joiner.keyboard.press("Escape");
  await expect(joiner.getByTestId("tour")).toHaveCount(0);
  await expect(box(joiner, "first-look", "done")).toBeVisible();
  await expect.poll(async () => (await settingsOf(joinerId))?.toursSeen).toEqual(["today"]);

  // Saying what suits you is Preferences, and ticks once anything is said.
  await card.getByTestId("first-prefs").click();
  await expect(joiner).toHaveURL(/\/you\/prefs$/);
  expect((await admin().from("members").update({ suits_days: [2] }).eq("house_id", houseId).eq("user_id", joinerId)).error).toBeNull();
  await joiner.goto("/today");
  await expect(box(joiner, "first-prefs", "done")).toBeVisible();

  // The one who was dealt the week has their John, not this.
  const dealt = await theirs.newPage();
  await dealt.goto("/today");
  await expect(today(dealt).getByTestId("next-up")).toBeVisible();
  await expect(dealt.getByTestId("first-steps")).toHaveCount(0);
  await theirs.close();
});
