import { describe, expect, it } from "vitest";
import { wordsFor } from "./words-for";

import type { AwayPeriod } from "./away";
import { awayLines, moneyLines, monthLostLine, monthMoney, owingLines, perkLines, type HistoryRow } from "./house-person";
import { joinParts, monthAbbr, monthsInWords, monthWord, owedMonths, settleRows, shareOutDay, stakeRules, type PageMember } from "./house-page";
import { standingExtras } from "./standings";
import type { TableRow } from "./points";
import { buildStake, type LedgerRow } from "./stake";

const words = wordsFor("en", "housemates");

const MEMBERS: PageMember[] = [
  { userId: "sam", name: "Sam Carter", role: "admin", streak: 6, immunityTokenCount: 1, swapTokenCount: 1 },
  { userId: "priya", name: "Priya Shah", role: "member", streak: 5, immunityTokenCount: 0, swapTokenCount: 0 },
  { userId: "tom", name: "Tom Reilly", role: "member", streak: 0, immunityTokenCount: 0, swapTokenCount: 0 },
  { userId: "megan", name: "Megan Doyle", role: "member", streak: 0, immunityTokenCount: 0, swapTokenCount: 0 },
];
const IDS = MEMBERS.map((m) => m.userId);

let nextId = 1;
function entry(user_id: string, kind: string, amount_minor: number, month: string, extra: Partial<LedgerRow> = {}): LedgerRow {
  const id = nextId++;
  return { id, user_id, kind, amount_minor, month, counterparty_user_id: null, created_at: `${month}-10T12:00:00Z`, ...extra };
}

function row(userId: string, points: number, done = 0, late = 0, missed = 0, rank = 1): TableRow {
  return { userId, points, done, late, missed, covered: 0, helped: 0, rank };
}

const projection = (net: Record<string, number>, forfeited: Record<string, number> = {}) =>
  IDS.map((id) => ({
    userId: id,
    forfeitedRaw: forfeited[id] ?? 0,
    forfeited: forfeited[id] ?? 0,
    received: (net[id] ?? 0) + (forfeited[id] ?? 0),
    net: net[id] ?? 0,
  }));

describe("month words", () => {
  it("names a month, short and long, the same in every time zone", () => {
    expect(monthWord("2026-10", words)).toBe("October");
    expect(monthAbbr("2026-10", words)).toBe("Oct");
    expect(monthWord("2026-01", words)).toBe("January");
  });

  it("shares a month out on the 1st of the next, over the new year too", () => {
    expect(shareOutDay("2026-10", words)).toBe("1 Nov");
    expect(shareOutDay("2026-12", words)).toBe("1 Jan");
  });

  it("lists months in words", () => {
    expect(monthsInWords([], words)).toBe("");
    expect(monthsInWords(["2026-09"], words)).toBe("September");
    expect(monthsInWords(["2026-08", "2026-09"], words)).toBe("August and September");
    expect(monthsInWords(["2026-07", "2026-08", "2026-09"], words)).toBe("July, August and September");
  });
});

describe("joinParts", () => {
  it("joins segments with a middle dot and merges neighbours of one tone", () => {
    expect(joinParts([[{ text: "1 pt" }], [{ text: "7 late", hazard: true }, { text: " in Oct" }], [{ text: "away" }]])).toEqual([
      { text: "1 pt, " },
      { text: "7 late", hazard: true },
      { text: " in Oct, away" },
    ]);
  });

  it("skips empty segments, and says nothing for nothing", () => {
    expect(joinParts([[{ text: "" }], [{ text: "5 pts" }], []])).toEqual([{ text: "5 pts" }]);
    expect(joinParts([])).toEqual([]);
  });
});

describe("owedMonths", () => {
  const closed = ["2026-08", "2026-09"];

  it("names the closed month a debt is from", () => {
    const ledger = [entry("tom", "forfeit", -400, "2026-09"), entry("sam", "share", 400, "2026-09")];
    expect(owedMonths(ledger, closed, "tom")).toEqual(["2026-09"]);
  });

  it("clears the oldest debt first with what's been paid", () => {
    const ledger = [
      entry("tom", "forfeit", -300, "2026-08"),
      entry("tom", "forfeit", -500, "2026-09"),
      entry("tom", "payment", 300, "2026-10", { counterparty_user_id: "sam" }),
    ];
    expect(owedMonths(ledger, closed, "tom")).toEqual(["2026-09"]);
  });

  it("keeps a month that's only partly paid", () => {
    const ledger = [entry("tom", "forfeit", -300, "2026-08"), entry("tom", "payment", 299, "2026-10", { counterparty_user_id: "sam" })];
    expect(owedMonths(ledger, closed, "tom")).toEqual(["2026-08"]);
  });

  it("lets a month someone was owed pay off another's debt", () => {
    const ledger = [entry("tom", "share", 200, "2026-08"), entry("tom", "forfeit", -200, "2026-09")];
    expect(owedMonths(ledger, closed, "tom")).toEqual([]);
  });

  it("ignores this month, still open, and other people", () => {
    const ledger = [entry("tom", "forfeit", -300, "2026-10"), entry("sam", "forfeit", -300, "2026-09")];
    expect(owedMonths(ledger, closed, "tom")).toEqual([]);
    expect(owedMonths([], closed, "tom")).toEqual([]);
  });

  it("counts several entries in one month together, cap refunds included", () => {
    const ledger = [
      entry("tom", "forfeit", -2300, "2026-09"),
      entry("tom", "cap_refund", 300, "2026-09"),
      entry("tom", "forfeit", -100, "2026-08"),
    ];
    expect(owedMonths(ledger, closed, "tom")).toEqual(["2026-08", "2026-09"]);
  });
});

describe("settleRows", () => {
  const ledger = [
    entry("tom", "forfeit", -935, "2026-09"),
    entry("sam", "share", 401, "2026-09"),
    entry("priya", "share", 534, "2026-09"),
  ];
  const stake = buildStake({ ledger, closedMonths: ["2026-09"], memberIds: IDS, stakeMinor: 2000, month: "2026-10" });

  it("gives what's owed to you a button each, the first one amber", () => {
    const rows = settleRows({ transfers: stake.transfers, me: "priya", members: MEMBERS, currency: "GBP", ledger, closedMonths: ["2026-09"] }, words);
    expect(rows).toEqual([
      {
        key: "tom-priya",
        userId: "tom",
        name: "Tom Reilly",
        owedToYou: true,
        amount: 534,
        title: "Tom owes you £5.34 for September",
        meta: words('house.page.paidHowYouLike'),
        action: "Mark £5.34 received",
        // A screen reader hears the button away from its row, so it names who paid.
        spoken: "Mark Tom’s £5.34 received",
        primary: true,
        splitwise: null,
      },
    ]);
  });

  it("makes only the first button amber when several owe you", () => {
    const transfers = [
      { from: "tom", to: "sam", amount: 300 },
      { from: "megan", to: "sam", amount: 100 },
    ];
    const rows = settleRows({ transfers, me: "sam", members: MEMBERS, currency: "GBP", ledger: [], closedMonths: [] }, words);
    expect(rows.map((r) => [r.title, r.primary, r.meta])).toEqual([
      ["Tom owes you £3", true, words('house.page.paidHowYouLike')],
      ["Megan owes you £1", false, words('house.page.paidHowYouLike')],
    ]);
  });

  it("says what you owe, for when, and that it waits on them", () => {
    const rows = settleRows({ transfers: stake.transfers, me: "tom", members: MEMBERS, currency: "GBP", ledger, closedMonths: ["2026-09"] }, words);
    expect(rows.map((r) => [r.title, r.meta, r.action, r.primary])).toEqual([
      ["You owe Priya £5.34 for September", "Waiting for Priya to confirm", null, false],
      ["You owe Sam £4.01 for September", "Waiting for Sam to confirm", null, false],
    ]);
    // With no closed month to name, it only waits.
    const bare = settleRows({ transfers: stake.transfers, me: "tom", members: MEMBERS, currency: "GBP", ledger: [], closedMonths: [] }, words);
    expect([bare[0].title, bare[0].meta]).toEqual(["You owe Priya £5.34", words('house.page.waitingFor', { name: "Priya" })]);
  });

  it("draws nothing when you're square, or it's between others", () => {
    expect(settleRows({ transfers: [], me: "sam", members: MEMBERS, currency: "GBP", ledger: [], closedMonths: [] }, words)).toEqual([]);
    const theirs = [{ from: "tom", to: "priya", amount: 534 }];
    expect(settleRows({ transfers: theirs, me: "megan", members: MEMBERS, currency: "GBP", ledger, closedMonths: [] }, words)).toEqual([]);
  });

  it("settles up with someone who moved out as Splitwise does: you mark it, whichever way it's owed", () => {
    const transfers = [
      { from: "ben", to: "sam", amount: 50 },
      { from: "tom", to: "sam", amount: 300 },
    ];
    const rows = settleRows({ transfers, me: "sam", members: MEMBERS, currency: "GBP", ledger: [], closedMonths: [] }, words);
    expect(rows.map((r) => [r.title, r.meta, r.action, r.spoken, r.primary])).toEqual([
      [`${words('common.shell.formerHousemate')} owes you £0.50`, words('house.page.paidHowYouLike'), "Mark £0.50 received", `Mark ${words('common.shell.formerHousemate')}’s £0.50 received`, true],
      ["Tom owes you £3", words('house.page.paidHowYouLike'), "Mark £3 received", "Mark Tom’s £3 received", false],
    ]);
    // Owed to someone who moved out, who can't mark it here: you mark it paid.
    const owing = settleRows({ transfers: [{ from: "sam", to: "ben", amount: 50 }], me: "sam", members: MEMBERS, currency: "GBP", ledger: [], closedMonths: [] }, words);
    expect(owing.map((r) => [r.title, r.meta, r.action, r.spoken, r.owedToYou, r.primary])).toEqual([
      ["You owe someone who left £0.50", "They’ve moved out, so you mark it paid", "Mark £0.50 paid", "Mark your £0.50 to someone who left paid", false, true],
    ]);
    // The page's one amber button is the first thing to mark, owed to you first.
    const both = settleRows({ transfers: [{ from: "sam", to: "ben", amount: 50 }, { from: "tom", to: "sam", amount: 300 }], me: "sam", members: MEMBERS, currency: "GBP", ledger: [], closedMonths: [] }, words);
    expect(both.map((r) => [r.action, r.primary])).toEqual([["Mark £3 received", true], ["Mark £0.50 paid", false]]);
    // Owed to someone still here, they mark it, as ever.
    const here = settleRows({ transfers: [{ from: "sam", to: "tom", amount: 50 }], me: "sam", members: MEMBERS, currency: "GBP", ledger: [], closedMonths: [] }, words);
    expect(here.map((r) => [r.meta, r.action])).toEqual([["Waiting for Tom to confirm", null]]);
  });

  it("in a Splitwise house, gives what's owed to you its line to copy there and Added to Splitwise", () => {
    const owed = settleRows({ transfers: stake.transfers, me: "priya", members: MEMBERS, currency: "GBP", ledger, closedMonths: ["2026-09"], settleIn: "splitwise" }, words);
    expect(owed.map((r) => [r.title, r.meta, r.action, r.spoken, r.primary])).toEqual([
      ["Tom owes you £5.34 for September", "Add it in Splitwise: paid by you, Tom owes all of it", "Added to Splitwise", "Mark Tom’s £5.34 added to Splitwise", true],
    ]);
    // Splitwise's amount box takes the bare number.
    expect(owed[0].splitwise).toEqual({ description: "Jonz Stake, September", amount: "5.34", shown: "£5.34", spoken: "Copy Tom’s £5.34" });
    // What you owe waits for them to add it; nothing to copy.
    const owing = settleRows({ transfers: stake.transfers, me: "tom", members: MEMBERS, currency: "GBP", ledger, closedMonths: ["2026-09"], settleIn: "splitwise" }, words);
    expect(owing.map((r) => [r.meta, r.splitwise])).toEqual([
      ["Priya adds it to Splitwise", null],
      ["Sam adds it to Splitwise", null],
    ]);
    // Whole amounts copy without pence; someone who moved out pays you directly, not in the house's Splitwise.
    const left = settleRows({ transfers: [{ from: "ben", to: "sam", amount: 50 }, { from: "tom", to: "sam", amount: 300 }], me: "sam", members: MEMBERS, currency: "GBP", ledger: [], closedMonths: [], settleIn: "splitwise" }, words);
    expect(left.map((r) => [r.meta, r.action, r.splitwise?.amount ?? null, r.splitwise?.description ?? null])).toEqual([
      [words('house.page.paidHowYouLike'), "Mark £0.50 received", null, null],
      ["Add it in Splitwise: paid by you, Tom owes all of it", "Added to Splitwise", "3", "Jonz Stake"],
    ]);
  });
});

describe("standingExtras", () => {
  it("adds streak, skips and swap ready after the counts, in that order, and nothing for someone with none", () => {
    const extras = standingExtras({ members: MEMBERS, currency: "GBP" }, words);
    expect(extras.get("sam")?.perks).toEqual(["6-week streak", "1 skip", "swap ready"]);
    expect(extras.get("priya")?.perks).toEqual(["5-week streak"]);
    expect(extras.get("tom")?.perks).toEqual([]);
  });

  it("ends a row with the month's money and its sign, in hazard only when it's lost, once the Stake is read", () => {
    const extras = standingExtras({ members: MEMBERS, currency: "GBP", projection: projection({ priya: 400, tom: -934 }, { tom: 1000 }) }, words);
    expect(["priya", "tom", "megan"].map((id) => [extras.get(id)?.money, extras.get(id)?.losing])).toEqual([
      ["+£4", false],
      ["−£9.34", true],
      ["£0", false],
    ]);
    expect(standingExtras({ members: MEMBERS, currency: "GBP" }, words).get("priya")).toMatchObject({ money: null, losing: false });
  });

  it("in a family, ends a kid's row with the pocket money they've earned, never as money lost", () => {
    const extras = standingExtras({ members: MEMBERS, currency: "GBP", family: true, earned: { priya: 30 } }, words);
    expect([extras.get("priya"), extras.get("tom")]).toMatchObject([{ money: "30p", losing: false }, { money: "£0", losing: false }]);
    expect(standingExtras({ members: MEMBERS, currency: "GBP", family: true }, words).get("priya")?.money).toBeNull();
  });
});

describe("stakeRules", () => {
  it("puts the house's own amounts in the words", () => {
    const rules = stakeRules({ currency: "GBP", stakeMinor: 2000, lateForfeitMinor: 100, missedForfeitMinor: 300 }, 50, words);
    expect(rules.map((r) => r.label)).toEqual(["Points", "The Stake", "Skips", "Swap", "Fair shares"]);
    expect(rules[1].body).toContain("Everyone puts in £20 a month. A late John costs £1 and a missed one £3");
    expect(rules[2].body).toContain("Every 4 clean weeks in a row");
    expect(rules[4].body).toContain("from the day they joined");
    expect(rules[4].body).toContain("made up by half");
  });

  it("falls back to in full for a setting it doesn't know", () => {
    const rules = stakeRules({ currency: "EUR", stakeMinor: 1050, lateForfeitMinor: 50, missedForfeitMinor: 150 }, 75, words);
    expect(rules[1].body).toContain("€10.50");
    expect(rules[4].body).toContain("made up in full");
  });
});

describe("a housemate's page", () => {
  it("counts down to the next skip, and lists the skips held", () => {
    expect(perkLines({ streak: 6, immunityTokenCount: 1, swapTokenCount: 1 }, words).map((l) => [l.title, l.meta[0].text])).toEqual([
      ["6-week streak", "Next skip in 2 weeks"],
      ["1 skip", words('people.person.immunityMeta')],
      ["Swap ready", words('people.person.swapMeta')],
    ]);
    expect(perkLines({ streak: 4, immunityTokenCount: 0, swapTokenCount: 0 }, words).map((l) => l.meta[0].text)).toEqual([
      "Next skip in 4 weeks",
      words('people.person.noTokensMeta'),
    ]);
    expect(perkLines({ streak: 9, immunityTokenCount: 2, swapTokenCount: 0 }, words)[0].meta[0].text).toBe("2 skips, the most anyone can hold");
    expect(perkLines({ streak: 0, immunityTokenCount: 0, swapTokenCount: 0 }, words).map((l) => l.title)).toEqual([
      words('people.person.noStreak'),
      words('people.person.noTokens'),
    ]);
  });

  it("breaks down the month's money, forfeits in hazard", () => {
    const lines = moneyLines({
      projection: { userId: "tom", forfeitedRaw: 1000, forfeited: 1000, received: 66, net: -934 },
      month: "2026-10",
      stakeMinor: 2000,
      record: row("tom", 6, 2, 7, 1),
      currency: "GBP",
    }, words);
    expect(lines.map((l) => [l.title, l.value, l.losing])).toEqual([
      [words('people.person.forfeited'), "−£10", true],
      [words('people.person.share'), "+£0.66", undefined],
      [words('people.person.net'), "−£9.34", true],
    ]);
    expect(lines[0].meta).toEqual([{ text: "7 late, 1 missed", hazard: true, icon: "x" }, { text: " in Oct" }]);
    expect(lines[1].meta).toEqual([{ text: "Split 1 Nov" }]);
  });

  it("says when the stake capped what they forfeited, and nothing for a clean month", () => {
    const capped = moneyLines({
      projection: { userId: "tom", forfeitedRaw: 2300, forfeited: 2000, received: 0, net: -2000 },
      month: "2026-10",
      stakeMinor: 2000,
      currency: "GBP",
    }, words);
    expect(capped[0].meta).toEqual([{ text: "Capped at the £20 stake" }]);
    const clean = moneyLines({ projection: undefined, month: "2026-10", stakeMinor: 2000, currency: "GBP" }, words);
    expect(clean.map((l) => [l.value, l.losing])).toEqual([
      ["£0", false],
      ["£0", undefined],
      ["£0", false],
    ]);
    expect(clean[0].meta).toEqual([{ text: words('people.person.noneForfeited') }]);
  });

  it("says what they owe you or you owe them, and keeps what others owe between them", () => {
    const ledger = [entry("tom", "forfeit", -935, "2026-09")];
    const transfers = [
      { from: "tom", to: "priya", amount: 534 },
      { from: "tom", to: "sam", amount: 401 },
    ];
    const input = { transfers, members: MEMBERS, currency: "GBP" as const, ledger, closedMonths: ["2026-09"] };
    // Yours to mark received, said as House's settle-up says it; what Tom owes Priya stays between them.
    expect(owingLines({ ...input, personId: "tom", me: "sam" }, words).map((l) => [l.title, l.meta[0].text])).toEqual([
      ["Tom owes you £4.01 for September", words('house.page.paidHowYouLike')],
    ]);
    expect(owingLines({ ...input, personId: "priya", me: "sam" }, words)).toEqual([]);
    expect(owingLines({ ...input, personId: "tom", me: "tom" }, words).map((l) => [l.title, l.meta[0].text])).toEqual([
      ["You owe Priya £5.34 for September", "Waiting for Priya to confirm"],
      ["You owe Sam £4.01 for September", "Waiting for Sam to confirm"],
    ]);
    expect(owingLines({ ...input, personId: "megan", me: "sam" }, words)).toEqual([]);
    // With someone who moved out, you mark it either way: said as House's settle-up says it.
    const left = owingLines({ ...input, transfers: [{ from: "sam", to: "ben", amount: 100 }], personId: "sam", me: "sam" }, words);
    expect(left.map((l) => [l.title, l.meta[0].text])).toEqual([["You owe someone who left £1", words('house.page.goneMarkPaid')]]);
    const theirs = owingLines({ ...input, transfers: [{ from: "ben", to: "sam", amount: 100 }], personId: "sam", me: "sam" }, words);
    expect(theirs.map((l) => [l.title, l.meta[0].text])).toEqual([["Someone who left owes you £1", words('house.page.paidHowYouLike')]]);
    const house = settleRows({ ...input, transfers: [{ from: "sam", to: "ben", amount: 100 }, { from: "ben", to: "sam", amount: 100 }], me: "sam" }, words);
    expect(house.map((r) => r.meta)).toEqual([...theirs, ...left].map((l) => l.meta[0].text));
  });

  it("lists their time away from today on, or says there's none", () => {
    const periods: AwayPeriod[] = [
      { id: "later", userId: "megan", startsOn: "2026-12-20", endsOn: "2026-12-27", note: null },
      { id: "now", userId: "megan", startsOn: "2026-10-25", endsOn: "2026-10-28", note: "Cork" },
      { id: "past", userId: "megan", startsOn: "2026-10-01", endsOn: "2026-10-03", note: null },
      { id: "theirs", userId: "tom", startsOn: "2026-11-01", endsOn: "2026-11-01", note: null },
    ];
    expect(awayLines(periods, "megan", "2026-10-26", words).map((l) => [l.title, l.meta[0].text])).toEqual([
      ["25–28 Oct", "Away now, Cork"],
      ["20–27 Dec", words('people.person.booked')],
    ]);
    // The last day away still counts as away.
    expect(awayLines(periods, "megan", "2026-10-28", words)[0].meta[0].text).toBe("Away now, Cork");
    // None: the page says so in a sentence of its own.
    expect(awayLines(periods, "sam", "2026-10-26", words)).toEqual([]);
  });
});

describe("monthMoney", () => {
  const h = (row: LedgerRow, john: HistoryRow["john"] = null): HistoryRow => ({ ...row, john });
  const ledger: HistoryRow[] = [
    h(entry("tom", "forfeit", -100, "2026-10", { id: 1, created_at: "2026-10-20T23:30:00Z" }), { name: "Descale the kettle", outcome: "late" }),
    h(entry("tom", "forfeit", -300, "2026-10", { id: 2, created_at: "2026-10-18T09:00:00Z" }), { name: "Bins out", outcome: "missed" }),
    h(entry("priya", "forfeit", -300, "2026-10", { id: 3, created_at: "2026-10-18T10:00:00Z" }), { name: "Wipe the hob", outcome: "missed" }),
    h(entry("sam", "forfeit", -100, "2026-10", { id: 4, created_at: "2026-10-03T10:00:00Z" }), { name: "Floors", outcome: "late" }),
    h(entry("sam", "share", 350, "2026-10", { id: 5, created_at: "2026-11-01T00:05:00Z" })),
    h(entry("megan", "share", 450, "2026-10", { id: 6, created_at: "2026-11-01T00:05:00Z" })),
    h(entry("tom", "share", 0, "2026-10", { id: 7, created_at: "2026-11-01T00:05:00Z" })),
    h(entry("tom", "payment", 266, "2026-10", { id: 8, counterparty_user_id: "megan", created_at: "2026-10-12T10:00:00Z" })),
    h(entry("megan", "payment", -266, "2026-10", { id: 9, counterparty_user_id: "tom", created_at: "2026-10-12T10:00:00Z" })),
    h(entry("sam", "share", 401, "2026-09", { id: 10, created_at: "2026-10-01T00:05:00Z" })),
  ];
  const input = { ledger, members: MEMBERS, currency: "GBP" as const, zone: "Europe/London" };
  const october = monthMoney({ ...input, me: "sam" }, "2026-10", words);

  it("shows each person once, the most lost first: what they lost and got, and where it leaves them", () => {
    expect(october.label).toBe("October 2026");
    expect(october.people.map((p) => [p.name, p.fullName, p.meta, p.net, p.trend, p.lost])).toEqual([
      ["Tom", "Tom Reilly", "1 late, 1 missed", "−£4", "down", "−£4"],
      ["Priya", "Priya Shah", "1 missed", "−£3", "down", "−£3"],
      // Lost and got: both amounts, and what they came out with.
      ["You", "Sam Carter", `1 late, ${words("house.stake.lostGot", { lost: "£1", got: "£3.50" })}`, "+£2.50", "up", "−£1"],
      // Only got: their share of the others' losses.
      ["Megan", "Megan Doyle", words("house.stake.gotShare"), "+£4.50", "up", null],
    ]);
  });

  it("returns what was over the stake against what was lost, and says a level month as level", () => {
    const capped = [
      h(entry("tom", "forfeit", -300, "2026-10", { id: 1 }), { name: "Bins out", outcome: "missed" }),
      h(entry("tom", "cap_refund", 300, "2026-10", { id: 2 })),
    ];
    expect(monthMoney({ ...input, ledger: capped, me: "sam" }, "2026-10", words).people.map((p) => [p.meta, p.net, p.trend, p.lost])).toEqual([
      ["1 missed", "£0", "level", null],
    ]);
  });

  it("keeps payments in words, a payment between others once and without its amount", () => {
    expect(october.others.map((l) => [l.title, l.meta, l.amount, l.losing])).toEqual([
      ["Tom paid Megan", words("house.stake.received", { day: "Mon 12 Oct" }), null, false],
    ]);
    // A payment you're in, from your side, unsigned: the ledger books it the other way round from the cash.
    expect(monthMoney({ ...input, me: "megan" }, "2026-10", words).others.map((l) => [l.title, l.amount])).toEqual([["Tom paid you", "£2.66"]]);
    expect(monthMoney({ ...input, me: "tom" }, "2026-10", words).others.map((l) => [l.title, l.amount])).toEqual([["You paid Megan", "£2.66"]]);
  });

  it("names someone who left, and is empty for a month with nothing in it", () => {
    const gone = [
      h(entry("ben", "payment", 100, "2026-10", { counterparty_user_id: "tom" })),
      h(entry("tom", "payment", -100, "2026-10", { counterparty_user_id: "ben" })),
    ];
    expect(monthMoney({ ...input, ledger: gone, me: "sam" }, "2026-10", words).others.map((l) => l.title)).toEqual([
      `${words("common.shell.formerHousemate")} paid Tom`,
    ]);
    const empty = monthMoney({ ...input, me: "sam" }, "2026-08", words);
    expect([empty.people, empty.others]).toEqual([[], []]);
  });

  it("says who lost what in a line, or that nothing was late or missed", () => {
    expect(monthLostLine(october, words)).toBe(words("house.stake.lostLine", { people: "Tom −£4, Priya −£3, You −£1" }));
    expect(monthLostLine(monthMoney({ ...input, me: "sam" }, "2026-09", words), words)).toBe(words("house.stake.cleanMonth"));
  });

  it("puts each person's part of the House Pass in their month, and says once who bought it and how it was split", () => {
    // Split the Pass: Megan bought it; 250p between four is 62p each, and she keeps the 2p over.
    const pass = [
      ...ledger,
      h(entry("megan", "pass", 186, "2026-10", { id: 20 })),
      ...["sam", "priya", "tom"].map((id, i) => h(entry(id, "pass", -62, "2026-10", { id: 21 + i, counterparty_user_id: "megan" }))),
    ];
    const month = monthMoney({ ...input, ledger: pass, me: "sam" }, "2026-10", words);
    const part = (amount: string) => words("house.stake.passPart", { amount });
    expect(month.people.map((p) => [p.name, p.meta, p.net, p.lost])).toEqual([
      ["Tom", `1 late, 1 missed, ${part("−£0.62")}`, "−£4.62", "−£4"],
      ["Priya", `1 missed, ${part("−£0.62")}`, "−£3.62", "−£3"],
      ["You", `1 late, ${words("house.stake.lostGot", { lost: "£1", got: "£3.50" })}, ${part("−£0.62")}`, "+£1.88", "−£1"],
      ["Megan", `${words("house.stake.gotShare")}, ${part("+£1.86")}`, "+£6.36", null],
    ]);
    expect(month.others.map((l) => [l.title, l.meta, l.amount])).toEqual([
      ["Megan paid for the House Pass", "Split between 4, £0.62 each", null],
      ["Tom paid Megan", words("house.stake.received", { day: "Mon 12 Oct" }), null],
    ]);
    expect(monthMoney({ ...input, ledger: pass, me: "megan" }, "2026-10", words).others[0].title).toBe("You paid for the House Pass");
    // Nothing late or missed but the Pass: only their part, the buyer last, and the line still says the month was clean.
    const only = monthMoney({ ...input, ledger: pass.filter((r) => r.kind === "pass"), me: "sam" }, "2026-10", words);
    expect(only.people.map((p) => [p.name, p.meta])).toEqual([
      ["You", part("−£0.62")],
      ["Priya", part("−£0.62")],
      ["Tom", part("−£0.62")],
      ["Megan", part("+£1.86")],
    ]);
    expect(monthLostLine(only, words)).toBe(words("house.stake.cleanMonth"));
  });
});
