import { formatMoney, monthLabel, monthOf, wordsFor } from "@app/core";
import { expect, test, type Browser } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";
import { rightNow } from "../tests/support/clock";

const words = wordsFor("en", "housemates");

// The Stake in the Expo app's web build: a closed month's money on the
// Track record's Month, what it left owing on House, and the person paid
// marking it received there; and leaving waiting until it is.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

/** The month before this one, as `yyyy-MM`. */
function lastMonth(): string {
  const [y, m] = monthOf(rightNow(), "Europe/London").split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/**
 * Last month `who` missed a John with a £4 fee, everyone having lived here
 * a week before it, and the month is split. Gives the month.
 */
async function missedLastMonth(houseId: string, who: string): Promise<string> {
  const month = lastMonth();
  const db = admin();
  const missedAt = new Date(`${month}-15T12:00:00Z`);
  const joined = new Date(missedAt.getTime() - 7 * 86_400_000).toISOString();
  expect((await db.from("members").update({ joined_at: joined }).eq("house_id", houseId)).error).toBeNull();
  const rules = {
    house_id: houseId,
    starts_at: new Date(missedAt.getTime() - 1000).toISOString(),
    timezone: "Europe/London",
    kind: "housemates",
    pocket_cap_minor: 0,
    stake_minor: 2000,
    late_forfeit_minor: 400,
    missed_forfeit_minor: 400,
    pass_plan: "founding" as const,
    pass_ends_at: null,
    splits_pass: false,
  };
  expect((await db.from("house_rule_changes").insert(rules)).error).toBeNull();
  const { data: past, error } = await db
    .from("weeks")
    .insert({ house_id: houseId, starts_on: `${month}-15`, starts_at: missedAt.toISOString(), ends_at: new Date(missedAt.getTime() + 86_400_000).toISOString() })
    .select("id")
    .single();
  expect(error).toBeNull();
  const missed = { house_id: houseId, week_id: past!.id, user_id: who, name: "Bins out", points: 2, due_at: missedAt.toISOString(), outcome: "missed" as const, settled_at: missedAt.toISOString() };
  expect((await db.from("assignments").insert(missed)).error).toBeNull();
  expect((await db.from("month_closes").insert({ house_id: houseId, month })).error).toBeNull();
  return month;
}

/** Ava and Ben in a dealt house, each in their own browser. */
async function avaAndBen(browser: Browser, house: string) {
  const avaContext = await browser.newContext();
  const benContext = await browser.newContext();
  const { userId: ava, houseId, housemateIds } = await dealtHouseInClient(
    avaContext,
    "Ava Stake",
    house,
    [{ name: "Bins out", preset: "bins" }],
    [{ context: benContext, name: "Ben Stake" }],
  );
  const ben = housemateIds[0];
  made.push(ava, ben);
  return { avaContext, benContext, ava, ben, houseId };
}

/** Someone moves out: leaving keeps them in past_members, as moving out does. */
async function movesOut(houseId: string, userId: string) {
  expect((await admin().from("members").delete().eq("house_id", houseId).eq("user_id", userId)).error).toBeNull();
}

test("a closed month's debt is settled once the person paid marks it received", async ({ browser }) => {
  const { avaContext, benContext, ben, houseId } = await avaAndBen(browser, "Flat 50");

  // Last month Ben missed a John with a £4 fee, and the month is split: the
  // ledger works out from those facts that it went to Ava, who lived here then too.
  const month = await missedLastMonth(houseId, ben);

  // Money by month went into the Track record: the old links land on its Month.
  const four = formatMoney(400, "GBP", words);
  const benPage = await benContext.newPage();
  await benPage.goto("/stake");
  await expect(benPage).toHaveURL(/\/week\/record\?span=month$/);
  await expect(benPage.getByRole("heading", { name: words("week.record.title") })).toBeVisible();
  // Last month's Month has its money, his loss on its row and in its sheet.
  await benPage.goto(`/week/record?span=month&at=${month}`);
  const money = benPage.getByTestId("record-screen").getByTestId("month-money-row");
  await expect(money).toContainText(words("house.stake.monthMoney", { month: monthLabel(month, words).split(" ")[0] }));
  await expect(money).toContainText(words("house.stake.lostLine", { people: `${words("house.page.you")} −${four}` }));
  await money.click();
  await expect(benPage).toHaveURL(/money=1/);
  const sheet = benPage.getByTestId("month-sheet");
  const people = sheet.getByTestId("month-person");
  await expect(people).toHaveCount(2);
  await expect(people.first()).toContainText(words("house.page.missedCount", { n: 1 }));
  await expect(people.first()).toContainText(`−${four}`);
  await expect(people.last()).toContainText(words("house.stake.gotShare"));
  await expect(people.last()).toContainText(`+${four}`);
  await sheet.getByRole("button", { name: words("common.shell.close") }).click();
  await expect(sheet).toHaveCount(0);
  await benPage.goto("/house");

  // On House, settling up says what he owes, with nothing to mark.
  await expect(benPage).toHaveURL(/\/house$/);
  const owed = benPage.getByTestId("house-screen").getByTestId("settle-up").getByTestId("transfer");
  await expect(owed).toHaveCount(1);
  await expect(owed).toContainText(words("house.page.youOwe", { name: "Ava", amount: four }));
  await expect(owed).toContainText(words('house.page.waitingFor', { name: "Ava" }));
  await expect(owed.getByRole("button")).toHaveCount(0);

  // Ava, paid, marks it received from settling up on House; the house is square, so settling up goes.
  const avaPage = await avaContext.newPage();
  await avaPage.goto("/today");
  await avaPage.getByRole("tab", { name: words('common.section.house') }).click();
  const avaHouse = avaPage.getByTestId("house-screen");
  const due = avaHouse.getByTestId("settle-up").getByTestId("transfer");
  await expect(due).toContainText(words("house.page.owesYou", { name: "Ben", amount: four }));
  await due.getByRole("button", { name: words('house.page.markReceivedFrom', { name: "Ben", amount: four }) }).click();
  await expect(due).toHaveCount(0);
  // Ben's House follows, live.
  await expect(owed).toHaveCount(0);

  // Square again: settling up goes.
  await expect(avaHouse.getByTestId("settle-up")).toHaveCount(0);
});

test("money with someone who moved out is marked by whoever is still here, as Splitwise does", async ({ browser }) => {
  const four = formatMoney(400, "GBP", words);
  const someone = words("common.shell.formerHousemate");

  // Ben missed last month's John, owing Ava £4, and moved out: Ava marks it received.
  const first = await avaAndBen(browser, "Flat 51");
  await missedLastMonth(first.houseId, first.ben);
  await movesOut(first.houseId, first.ben);
  const avaPage = await first.avaContext.newPage();
  await avaPage.goto("/house");
  const due = avaPage.getByTestId("house-screen").getByTestId("settle-up").getByTestId("transfer");
  await expect(due).toContainText(words("house.page.owesYou", { name: someone, amount: four }));
  await expect(due).toContainText(words("house.page.paidHowYouLike"));
  await due.getByRole("button", { name: words("house.page.markReceivedFrom", { name: someone, amount: four }) }).click();
  await expect(due).toHaveCount(0);

  // Ava missed one, owing Ben £4, and he moved out: she marks it paid herself.
  const second = await avaAndBen(browser, "Flat 52");
  await missedLastMonth(second.houseId, second.ava);
  await movesOut(second.houseId, second.ben);
  const owing = await second.avaContext.newPage();
  await owing.goto("/house");
  const mine = owing.getByTestId("house-screen").getByTestId("settle-up").getByTestId("transfer");
  const them = words("house.page.formerHousemate");
  await expect(mine).toContainText(words("house.page.youOwe", { name: them, amount: four }));
  await expect(mine).toContainText(words("house.page.goneMarkPaid"));
  await mine.getByRole("button", { name: words("house.page.markPaidTo", { name: them, amount: four }) }).click();
  await expect(mine).toHaveCount(0);
});

test("leaving waits until what you owe is marked paid", async ({ browser }) => {
  const four = formatMoney(400, "GBP", words);
  const { avaContext, benContext, ben, houseId } = await avaAndBen(browser, "Flat 53");

  // Ben missed last month's John, so he owes Ava £4: Leave says to settle up
  // first, with nothing to press but Cancel.
  await missedLastMonth(houseId, ben);
  const benPage = await benContext.newPage();
  await benPage.goto("/you");
  await benPage.getByTestId("you-screen").getByTestId("leave").click();
  const sheet = benPage.getByTestId("leave-sheet");
  await expect(sheet).toContainText(`You still owe Ava ${four}. ${words("house.lower.settleFirst")}`);
  await expect(sheet.getByTestId("confirm")).toHaveCount(0);
  await expect(sheet.getByTestId("leave-name")).toHaveCount(0);
  await sheet.getByTestId("cancel").click();
  await expect(sheet).toHaveCount(0);

  // Ava marks it received on House; then Ben can go.
  const avaPage = await avaContext.newPage();
  await avaPage.goto("/house");
  const due = avaPage.getByTestId("house-screen").getByTestId("settle-up").getByTestId("transfer");
  await due.getByRole("button", { name: words("house.page.markReceivedFrom", { name: "Ben", amount: four }) }).click();
  await expect(due).toHaveCount(0);
  await benPage.goto("/you");
  await benPage.getByTestId("you-screen").getByTestId("leave").click();
  await expect(sheet).toContainText(words("house.lower.costsNothing"));
  await sheet.getByTestId("leave-name").fill("Flat 53");
  await sheet.getByTestId("confirm").click();
  await expect(benPage).toHaveURL(/\/welcome$/);
});
