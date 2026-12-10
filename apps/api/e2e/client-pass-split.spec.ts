import { formatMoney, monthLabel, monthOf, monthWord, wordsFor } from "@app/core";
import { expect, test } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";
import { rightNow } from "../tests/support/clock";

const words = wordsFor("en", "housemates");

// Split the Pass (docs/specs/house-pass.md) in the Expo app's web build: the
// buyer turns it on from the Pass page (it starts off), everyone else is
// told what they owe them, and a closed month's sheet and Settle up carry
// each person's part of what the buyer paid.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

const DAY = 86_400_000;

/** The month before this one, as `yyyy-MM`. */
function lastMonth(): string {
  const [y, m] = monthOf(rightNow(), "Europe/London").split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/**
 * Ava bought a yearly House Pass on the 10th of last month for £29.99 and
 * split it with the house from before then; everyone lived here, and the
 * month is split. Its part that month is £2.50: £1.25 each.
 */
async function paidLastMonth(houseId: string, buyer: string): Promise<string> {
  const month = lastMonth();
  const db = admin();
  const paidAt = new Date(`${month}-10T09:00:00Z`);
  const before = new Date(paidAt.getTime() - 7 * DAY).toISOString();
  expect((await db.from("members").update({ joined_at: before }).eq("house_id", houseId)).error).toBeNull();
  const rules = {
    house_id: houseId,
    starts_at: before,
    timezone: "Europe/London",
    kind: "housemates",
    pocket_cap_minor: 0,
    stake_minor: 2000,
    late_forfeit_minor: 400,
    missed_forfeit_minor: 400,
    pass_plan: "yearly" as const,
    pass_ends_at: new Date(rightNow().getTime() + 200 * DAY).toISOString(),
    splits_pass: true,
  };
  expect((await db.from("house_rule_changes").insert(rules)).error).toBeNull();
  const ends = new Date(paidAt);
  ends.setUTCFullYear(ends.getUTCFullYear() + 1);
  const payment = {
    house_id: houseId,
    paid_by: buyer,
    amount_minor: 2999,
    currency: "GBP",
    paid_at: paidAt.toISOString(),
    starts_at: paidAt.toISOString(),
    ends_at: ends.toISOString(),
    stripe_invoice_id: `in_e2e_${houseId}`,
  };
  expect((await db.from("pass_payments").insert(payment)).error).toBeNull();
  expect((await db.from("month_closes").insert({ house_id: houseId, month })).error).toBeNull();
  return month;
}

test("the buyer splits the House Pass with the house, and everyone owes them their part", async ({ browser }) => {
  const avaContext = await browser.newContext();
  const benContext = await browser.newContext();
  const { userId: ava, houseId, housemateIds } = await dealtHouseInClient(
    avaContext,
    "Ava Split",
    "Flat 60",
    [{ name: "Bins out", preset: "bins" }],
    [{ context: benContext, name: "Ben Split" }],
  );
  const ben = housemateIds[0];
  made.push(ava, ben);
  const until = new Date(rightNow().getTime() + 200 * DAY).toISOString();
  expect((await admin().from("houses").update({ pass_plan: "yearly", pass_ends_at: until, pass_bought_by: ava }).eq("id", houseId)).error).toBeNull();
  const each = formatMoney(125, "GBP", words);

  // Ava bought it: her switch starts off, and saves at once.
  const avaPage = await avaContext.newPage();
  await avaPage.goto("/house/pass");
  const toggle = avaPage.getByRole("switch", { name: words("house.pass.split.title") });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(avaPage.getByTestId("pass-split-row")).toContainText(words("house.pass.split.off", { each }));
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(avaPage.getByTestId("pass-split-row")).toContainText(words("house.pass.split.on", { each }));
  // The switch shows the new state while it saves, so wait for the save.
  const saved = async () => (await admin().from("houses").select("splits_pass").eq("id", houseId).single()).data?.splits_pass;
  await expect.poll(saved).toBe(true);

  // Ben has no switch; he's told what he owes Ava.
  const benPage = await benContext.newPage();
  await benPage.goto("/house/pass");
  await expect(benPage.getByTestId("pass-split-yours")).toHaveText(words("house.pass.split.yours", { each, name: "Ava" }));
  await expect(benPage.getByRole("switch", { name: words("house.pass.split.title") })).toHaveCount(0);

  // Last month's split: Ben's part on his row, Ava's on hers, and once who paid and how it was split.
  const month = await paidLastMonth(houseId, ava);
  await benPage.goto(`/week/record?span=month&at=${month}`);
  const row = benPage.getByTestId("record-screen").getByTestId("month-money-row");
  await expect(row).toContainText(words("house.stake.monthMoney", { month: monthLabel(month, words).split(" ")[0] }));
  await row.click();
  const sheet = benPage.getByTestId("month-sheet");
  const people = sheet.getByTestId("month-person");
  await expect(people).toHaveCount(2);
  await expect(people.first()).toContainText(words("house.stake.passPart", { amount: `−${each}` }));
  await expect(people.last()).toContainText(words("house.stake.passPart", { amount: `+${each}` }));
  await expect(sheet.getByTestId("month-line").first()).toContainText(words("house.stake.passPaid", { me: "false", name: "Ava" }));
  await expect(sheet.getByTestId("month-line").first()).toContainText(words("house.stake.passSplit", { n: 2, each }));
  await sheet.getByRole("button", { name: words("common.shell.close") }).click();
  await expect(sheet).toHaveCount(0);

  // On House, Settle up says he owes Ava his part.
  await benPage.goto("/house");
  const owed = benPage.getByTestId("house-screen").getByTestId("settle-up").getByTestId("transfer");
  await expect(owed).toHaveCount(1);
  await expect(owed).toContainText(words("house.page.youOweFor", { name: "Ava", amount: each, months: monthWord(month, words) }));
  await expect(owed).toContainText(words("house.page.waitingFor", { name: "Ava" }));
});
