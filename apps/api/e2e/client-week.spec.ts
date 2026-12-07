import { expect, test, type Locator, type Page } from "@playwright/test";

import { tickHouse } from "../lib/engine/tick";
import { admin, CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";
import { fromNow, rightNow } from "../tests/support/clock";
import { wordsFor } from '@app/core';

const words = wordsFor('en', 'housemates');

// The board in the Expo app's web build: two housemates, one ticks, the
// other opens it from the board and disputes it in its John sheet. In a
// house of two the one voter can't strike it alone at once: it's decided
// when the vote closes (docs/specs/fair-checks.md). A phone shows a group per person; a
// laptop shows the house as a table. Either way a John is a `week-row`.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

/** Where a John shows on the board: its row in its owner's group on a phone, in the table on a laptop. */
function onBoard(page: Page, john: string): Locator {
  return page.getByTestId("week-screen").getByTestId("week-row").filter({ hasText: john }).filter({ visible: true });
}

test("dispute a housemate's tick from the board, and the house of two decides when the vote closes", async ({ browser }) => {
  const avaContext = await browser.newContext();
  const benContext = await browser.newContext();
  const { userId, houseId, housemateIds } = await dealtHouseInClient(
    avaContext,
    "Ava Board",
    "Flat 21",
    [
      { name: "Bins out", preset: "bins" },
      { name: "Wipe the hob", preset: "kitchen" },
    ],
    [{ context: benContext, name: "Ben Board" }],
  );
  made.push(userId, ...housemateIds);
  const { data: bens } = await admin().from("assignments").select("name").eq("house_id", houseId).eq("user_id", housemateIds[0]);
  expect(bens).toHaveLength(1);
  const benJohn = bens![0].name;

  // Ben ticks his, his one John: Next up on his Today.
  const ben = await benContext.newPage();
  await ben.goto("/today");
  const benToday = ben.getByTestId("today-screen");
  await expect(benToday.getByTestId("next-up-name")).toHaveText(benJohn);
  await benToday.getByTestId("next-up").getByRole("button", { name: words('john.row.markDone'), exact: true }).click();
  const mine = benToday.getByTestId("rest-of-week").getByTestId("my-john").filter({ hasText: benJohn });
  await expect(mine.getByRole("img", { name: words('today.nextUp.stateLabel.checking') })).toBeVisible();

  // Ava goes from Today to the board by its tab, and sees it done, still open to questions.
  const ava = await avaContext.newPage();
  await ava.goto("/today");
  await ava.getByRole("tab", { name: words('common.section.week') }).click();
  await expect(ava).toHaveURL(/\/week$/);
  // Week's own title: Today's This week card has the same heading while the tab changes over.
  await expect(ava.getByTestId("week-screen").getByRole("heading", { name: words('common.title.week') })).toBeVisible();
  const theirs = onBoard(ava, benJohn);
  await expect(theirs.getByRole("img", { name: words('today.nextUp.stateLabel.checking') })).toBeVisible();
  // It counts as done straight away: no mark of its own, and a line saying how long she can question it.
  await expect(theirs.getByTestId("status-checking")).toHaveCount(0);
  await expect(theirs).toContainText(words('john.sheet.questionsUntil', { when: "" }).trim());

  // The row opens its John sheet, where she disputes it. She's the only
  // voter, so it waits for the vote to close.
  await theirs.getByRole("button", { name: benJohn }).click();
  const sheet = ava.getByTestId("john-sheet");
  await expect(sheet.getByTestId("john-sheet-name")).toHaveText(benJohn);
  await sheet.getByRole("button", { name: words('john.dispute.open'), exact: true }).click();
  await sheet.getByLabel(words('john.dispute.label')).fill("Still greasy");
  await sheet.getByRole("button", { name: words('john.dispute.send') }).click();
  await expect(sheet.getByRole("button", { name: words('john.dispute.open'), exact: true })).toHaveCount(0);
  await expect(theirs.getByRole("img", { name: words('today.nextUp.stateLabel.disputed') })).toBeVisible();
  const { data: open } = await admin().from("disputes").select("id, resolution").eq("house_id", houseId);
  expect(open).toEqual([{ id: expect.any(String), resolution: null }]);

  // The vote closes with no photo from Ben: the tick is struck.
  await admin().from("disputes").update({ closes_at: fromNow(-1000).toISOString() }).eq("id", open![0].id);
  await tickHouse(admin(), houseId, rightNow());
  await ava.reload();
  await expect(onBoard(ava, benJohn).getByRole("img", { name: words('today.nextUp.stateLabel.open') })).toBeVisible();

  // Ben's Today follows: his John is open again.
  await ben.reload();
  await expect(benToday.getByTestId("next-up").getByRole("button", { name: words('john.row.markDone'), exact: true })).toBeVisible();
  await expect(benToday.getByTestId("next-up-name")).toHaveText(benJohn);
  const { data: struck } = await admin().from("disputes").select("resolution").eq("house_id", houseId);
  expect(struck).toEqual([{ resolution: "upheld" }]);
});

// Anyone who shares a John can say they did it before it can be covered
// (docs/specs/claims.md): its points are theirs and its holder isn't blamed;
// with its holder ticked as having helped, it's the holder's own John done
// with help. Either way its History, on its sheet, says what happened.
test("say you did a housemate's John from the board, then that they helped, and see it in its History", async ({ browser }) => {
  const avaContext = await browser.newContext();
  const benContext = await browser.newContext();
  const { userId, houseId, housemateIds } = await dealtHouseInClient(
    avaContext,
    "Ava Claim",
    "Flat 22",
    [
      { name: "Bins out", preset: "bins" },
      { name: "Wipe the hob", preset: "kitchen" },
    ],
    [{ context: benContext, name: "Ben Claim" }],
  );
  made.push(userId, ...housemateIds);
  const benId = housemateIds[0];
  const { data: bens } = await admin().from("assignments").select("id, name").eq("house_id", houseId).eq("user_id", benId);
  expect(bens).toHaveLength(1);
  const benJohn = bens![0];

  // Ava opens Ben's John from the board: she can say she did it.
  const ava = await avaContext.newPage();
  await ava.goto("/week");
  await onBoard(ava, benJohn.name).getByRole("button", { name: benJohn.name }).click();
  const sheet = ava.getByTestId("john-sheet");
  await expect(sheet.getByTestId("claim-body")).toHaveText(words('john.sheet.claimBody', { owner: "Ben", points: "2 pts" }));
  await sheet.getByTestId("sheet-claim").click();

  // It's hers, being checked, and Ben isn't blamed.
  await expect(sheet.getByTestId("ticked-line")).toContainText(words('john.sheet.ticked', { who: words('john.sheet.you'), when: "" }).trim());
  const { data: claimed } = await admin().from("assignments").select("claimed, covered_by").eq("id", benJohn.id).single();
  expect(claimed).toEqual({ claimed: true, covered_by: userId });
  const history = sheet.getByTestId("john-history").getByTestId("john-history-line");
  await expect(history.first()).toContainText(`You did Ben’s ${benJohn.name}`);
  await expect(history.last()).toContainText("Dealt to Ben");

  // She takes it back, and says it again with Ben as having helped: his John, done with help.
  await sheet.getByTestId("sheet-undo").click();
  await sheet.getByTestId("claim-with-help").click();
  await expect(sheet.getByTestId("roll-call-split")).toHaveText("2 pts ÷ 2, 1 pt each");
  await sheet.getByTestId("roll-call-done").click();
  await expect(sheet.getByTestId("crew-part").getByTestId("crew-member")).toHaveCount(2);
  const { data: helped } = await admin().from("assignments").select("claimed, covered_by, done_at").eq("id", benJohn.id).single();
  expect(helped).toMatchObject({ claimed: false, covered_by: null, done_at: expect.any(String) });
  const { data: crew } = await admin().from("crew_members").select("user_id, is_helper").eq("assignment_id", benJohn.id);
  expect(crew).toEqual(expect.arrayContaining([{ user_id: benId, is_helper: false }, { user_id: userId, is_helper: true }]));
  await expect(history.nth(1)).toContainText(`You did Ben’s ${benJohn.name}`);
  await expect(history.nth(1)).toContainText("undone");
});

// Who did it can change afterwards, while it's being checked (claims.md,
// "Changing who did it"): a housemate who helped says so beside Dispute, its
// History says it, and an Undo that says what it undoes takes it back.
test("say you helped with a housemate's ticked John, see it in its History, and take it back", async ({ browser }) => {
  const avaContext = await browser.newContext();
  const benContext = await browser.newContext();
  const { userId, houseId, housemateIds } = await dealtHouseInClient(
    avaContext,
    "Ava Helped",
    "Flat 23",
    [
      { name: "Bins out", preset: "bins" },
      { name: "Wipe the hob", preset: "kitchen" },
    ],
    [{ context: benContext, name: "Ben Helped" }],
  );
  made.push(userId, ...housemateIds);
  const benId = housemateIds[0];
  const { data: bens } = await admin().from("assignments").select("id, name").eq("house_id", houseId).eq("user_id", benId);
  expect(bens).toHaveLength(1);
  const benJohn = bens![0];

  // Ben ticks his John.
  const ben = await benContext.newPage();
  await ben.goto("/today");
  await ben.getByTestId("today-screen").getByTestId("next-up").getByRole("button", { name: words("john.row.markDone"), exact: true }).click();
  await expect.poll(async () => (await admin().from("assignments").select("done_at").eq("id", benJohn.id).single()).data?.done_at).not.toBeNull();

  // Ava helped: she says so, and it's split between them.
  const ava = await avaContext.newPage();
  await ava.goto("/week");
  await onBoard(ava, benJohn.name).getByRole("button", { name: benJohn.name }).click();
  const sheet = ava.getByTestId("john-sheet");
  await sheet.getByTestId("crew-change-open").click();
  await expect(sheet.getByTestId("crew-change-split")).toHaveText("2 pts ÷ 2, 1 pt each");
  await sheet.getByTestId("crew-change-save").click();
  await expect(sheet.getByTestId("crew-part").getByTestId("crew-member")).toHaveCount(2);
  const { data: crew } = await admin().from("crew_members").select("user_id, is_helper").eq("assignment_id", benJohn.id);
  expect(crew).toEqual(expect.arrayContaining([{ user_id: benId, is_helper: false }, { user_id: userId, is_helper: true }]));
  const said = `You helped with Ben’s ${benJohn.name}`;
  await expect(sheet.getByTestId("john-history").getByTestId("john-history-line").first()).toContainText(said);

  // She takes it back.
  await sheet.getByRole("button", { name: words("wall.history.undoLabel", { line: said }) }).click();
  await expect.poll(async () => (await admin().from("crew_members").select("user_id").eq("assignment_id", benJohn.id)).data?.length).toBe(0);
});
