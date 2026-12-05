import { describe, expect, it } from "vitest";
import { wordsFor } from "./words-for";

import type { AwayPeriod } from "./away";
import { awayLines, moneyLines, moneyMonths, owingLines, perkLines, recordLines, shareLine, sinceJoinedLines, stakeHistory, type HistoryRow } from "./house-person";
import { joinParts, monthAbbr, monthsInWords, monthWord, owedMonths, settleRows, shareOutDay, stakeRules, standingsKey, tableLines, tableMetaFit, type PageMember } from "./house-page";
import type { TableRow } from "./points";
import { buildStake, type LedgerRow } from "./stake";

const words = wordsFor("en", "housemates");

const MEMBERS: PageMember[] = [
  { userId: "sam", name: "Sam Carter", role: "admin", streak: 6, immunityTokens: 1, swapTokens: 1 },
  { userId: "priya", name: "Priya Shah", role: "member", streak: 5, immunityTokens: 0, swapTokens: 0 },
  { userId: "tom", name: "Tom Reilly", role: "member", streak: 0, immunityTokens: 0, swapTokens: 0 },
  { userId: "megan", name: "Megan Doyle", role: "member", streak: 0, immunityTokens: 0, swapTokens: 0 },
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

  it("names someone who has left as someone who left, with no button the database would refuse", () => {
    const transfers = [
      { from: "ben", to: "sam", amount: 50 },
      { from: "tom", to: "sam", amount: 300 },
    ];
    const rows = settleRows({ transfers, me: "sam", members: MEMBERS, currency: "GBP", ledger: [], closedMonths: [] }, words);
    expect(rows.map((r) => [r.title, r.meta, r.action, r.primary])).toEqual([
      [`${words('common.shell.formerHousemate')} owes you £0.50`, words('house.page.gone'), null, false],
      // The amber button goes to the first one that can be marked.
      ["Tom owes you £3", words('house.page.paidHowYouLike'), "Mark £3 received", true],
    ]);
    const owing = settleRows({ transfers: [{ from: "sam", to: "ben", amount: 50 }], me: "sam", members: MEMBERS, currency: "GBP", ledger: [], closedMonths: [] }, words);
    expect(owing.map((r) => [r.title, r.meta])).toEqual([["You owe someone who left £0.50", words('house.page.gone')]]);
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
    // Whole amounts copy without pence, and someone who has left still can't be marked.
    const left = settleRows({ transfers: [{ from: "ben", to: "sam", amount: 50 }, { from: "tom", to: "sam", amount: 300 }], me: "sam", members: MEMBERS, currency: "GBP", ledger: [], closedMonths: [], settleIn: "splitwise" }, words);
    expect(left.map((r) => [r.meta, r.action, r.splitwise?.amount ?? null, r.splitwise?.description ?? null])).toEqual([
      [words('house.page.gone'), null, null, null],
      ["Add it in Splitwise: paid by you, Tom owes all of it", "Added to Splitwise", "3", "Jonz Stake"],
    ]);
  });
});

describe("tableLines", () => {
  const base = {
    members: MEMBERS,
    me: "sam",
    month: "2026-10",
    currency: "GBP" as const,
    today: "2026-10-26",
  };
  const away: AwayPeriod[] = [{ id: "a1", userId: "megan", startsOn: "2026-10-29", endsOn: "2026-11-01", note: "Cork" }];

  it("keeps the standings' order, with you as You and everyone else by first name", () => {
    const lines = tableLines({ ...base, rows: [row("priya", 7), row("sam", 5, 0, 0, 0, 2), row("megan", 5, 0, 0, 0, 2), row("tom", 1)] }, words);
    expect(lines.map((l) => [l.title, l.me, l.name])).toEqual([
      ["Priya", false, "Priya Shah"],
      ["You", true, "Sam Carter"],
      ["Megan", false, "Megan Doyle"],
      ["Tom", false, "Tom Reilly"],
    ]);
  });

  it("says points, then streak and skips", () => {
    const [priya, sam] = tableLines({ ...base, rows: [row("priya", 7), row("sam", 1)], column: 680 }, words);
    expect(priya.meta).toEqual([{ text: "7 pts, 5-week streak" }]);
    expect(sam.meta).toEqual([{ text: "1 pt, 6-week streak, 1 skip" }]);
    const swapper = MEMBERS.map((m) => (m.userId === "tom" ? { ...m, swapTokens: 1 } : m));
    expect(tableLines({ ...base, members: swapper, rows: [row("tom", 3)] }, words)[0].meta).toEqual([{ text: "3 pts, swap ready" }]);
  });

  it("puts the month's late and missed first, in hazard, then time away", () => {
    const lines = tableLines({
      ...base,
      rows: [row("tom", 1), row("megan", 5)],
      monthRows: [row("tom", 6, 2, 7, 1), row("megan", 20, 8)],
      away,
    }, words);
    expect(lines[0].meta).toEqual([{ text: "1 pt, " }, { text: "7 late, 1 missed", hazard: true, icon: "x" }, { text: " in Oct" }]);
    expect(lines[1].meta).toEqual([{ text: "5 pts, away 29 Oct–1 Nov" }]);
    // Only late: late's clock marks it.
    const [late] = tableLines({ ...base, rows: [row("tom", 1)], monthRows: [row("tom", 6, 2, 2, 0)] }, words);
    expect(late.meta[1]).toEqual({ text: "2 late", hazard: true, icon: "clock" });
  });

  it("says at most two things after the points, and only what fits on one line", () => {
    const busy = MEMBERS.map((m) => (m.userId === "megan" ? { ...m, streak: 3, immunityTokens: 2 } : m));
    const text = (line: { meta: { text: string }[] }) => line.meta.map((p) => p.text).join("");
    // The month's misses come first; time away doesn't fit after them, so nothing lesser is said instead.
    const [missed] = tableLines({ ...base, members: busy, rows: [row("megan", 2)], monthRows: [row("megan", 2, 0, 0, 1)], away }, words);
    expect(text(missed)).toBe("2 pts, 1 missed in Oct");
    const [home] = tableLines({ ...base, members: busy, rows: [row("megan", 2)], column: 680 }, words);
    expect(text(home)).toBe("2 pts, 3-week streak, 2 skips");
    const [gone] = tableLines({ ...base, members: busy, rows: [row("megan", 2)], away }, words);
    expect(text(gone)).toBe("2 pts, away 29 Oct–1 Nov");
    // On the narrowest phone the skips are left out whole rather than cut off.
    const [narrow] = tableLines({ ...base, members: busy, rows: [row("megan", 2)], column: 360 }, words);
    expect(text(narrow)).toBe("2 pts, 3-week streak");
    expect(tableLines({ ...base, members: busy, rows: [row("megan", 2)] }, words)[0].meta).toEqual(narrow.meta);
  });

  it("leaves out what doesn't fit beside the money as it's drawn, on the reference phone", () => {
    const text = (line: { meta: { text: string }[] }) => line.meta.map((p) => p.text).join("");
    // Two-digit points and "+£40.01": the skip would be cut off, so it's left out.
    const [owed] = tableLines({ ...base, rows: [row("sam", 31)], projection: projection({ sam: 4001 }), column: 390 }, words);
    expect([text(owed), owed.money]).toEqual(["31 pts, 6-week streak", "+£40.01"]);
    // Level money is short, which leaves room for it.
    const [level] = tableLines({ ...base, rows: [row("sam", 31)], projection: projection({}), column: 390 }, words);
    expect([text(level), level.money]).toEqual(["31 pts, 6-week streak, 1 skip", "£0"]);
  });

  it("fits the meta line to the column it's in", () => {
    // Before the Stake is read, with room kept for a usual figure.
    expect(tableMetaFit(360)).toBe(25);
    expect(tableMetaFit(375)).toBe(27);
    expect(tableMetaFit(390)).toBe(30);
    // A laptop's column is capped at 680.
    expect(tableMetaFit(680)).toBe(71);
    // Beside the money as it's drawn.
    expect(tableMetaFit(390, "£0")).toBe(35);
    expect(tableMetaFit(390, "−£10.50")).toBe(28);
    expect(tableMetaFit(100)).toBe(0);
  });

  it("trails the month's money with its sign, in hazard only when it's lost", () => {
    const lines = tableLines({
      ...base,
      rows: [row("priya", 7), row("tom", 1), row("megan", 0)],
      projection: projection({ priya: 400, tom: -934 }, { tom: 1000 }),
    }, words);
    expect(lines.map((l) => [l.money, l.losing])).toEqual([
      ["+£4", false],
      ["−£9.34", true],
      ["£0", false],
    ]);
  });

  it("leaves the money off until the Stake is read", () => {
    const [line] = tableLines({ ...base, rows: [row("sam", 0)], column: 390 }, words);
    // The room for it is kept, so the line doesn't lose its end when the money lands.
    expect(line).toMatchObject({ money: null, losing: false, meta: [{ text: "0 pts, 6-week streak, 1 skip" }] });
  });

  it("shows nobody for an empty table, and someone who left by name", () => {
    expect(tableLines({ ...base, rows: [] }, words)).toEqual([]);
    expect(tableLines({ ...base, rows: [row("ben", 3)] }, words)[0]).toMatchObject({
      title: words('common.shell.formerHousemate'),
      name: words('common.shell.formerHousemate'),
    });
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
  it("gives their week and month, late and missed in hazard only when there are any", () => {
    const lines = recordLines(row("tom", 1, 1, 0, 0), row("tom", 6, 2, 7, 1), "2026-10", words);
    expect(lines).toEqual([
      { key: "week", title: "This week", meta: [{ text: "1 on time" }], value: "1 pt" },
      {
        key: "month",
        title: "October",
        meta: [{ text: "2 on time, " }, { text: "7 late, 1 missed", hazard: true, icon: "x" }],
        value: "6 pts",
      },
    ]);
    expect(recordLines(row("tom", 0, 0, 1, 0), null, "2026-10", words)[0].meta).toEqual([
      { text: "0 on time, " },
      { text: "1 late", hazard: true, icon: "clock" },
    ]);
    expect(recordLines(row("tom", 0), undefined, "2026-10", words).map((l) => l.key)).toEqual(["week"]);
    expect(recordLines(null, null, "2026-10", words)).toEqual([]);
  });

  it("lists Since you joined furthest ahead first, each with where they stand and no money marked", () => {
    const line = (userId: string, me = false) => ({ userId, me, title: userId, name: userId, meta: [{ text: "4 pts" }], money: "−£2", losing: true });
    const lines = sinceJoinedLines(
      [line("ana", true), line("sam"), line("jo")],
      [
        { userId: "sam", balance: -3.4, weeksToEven: 2 },
        { userId: "ana", balance: 0.2, weeksToEven: 0 },
        { userId: "jo", balance: 1.1, weeksToEven: 0 },
      ],
      words,
    );
    expect(lines.map((l) => [l.userId, l.meta, l.money, l.losing])).toEqual([
      ["jo", [{ text: "1 point ahead of the average" }], "+1", false],
      ["ana", [{ text: "Level with the average" }], null, false],
      ["sam", [{ text: "3.5 points behind the average" }], "−3.5", false],
    ]);
  });

  it("says where they stand against their share, rounded to the half point", () => {
    expect(shareLine({ userId: "tom", balance: -3.4, weeksToEven: 2 }, false, words)).toEqual({
      key: "share",
      title: "3.5 points behind the average",
      meta: [{ text: words('people.person.catchingUp', { weeks: 2 }) }],
      value: "−3.5",
    });
    expect(shareLine({ userId: "sam", balance: 1.1, weeksToEven: 0 }, true, words)).toMatchObject({
      title: "1 point ahead of the average",
      value: "+1",
    });
    expect(shareLine({ userId: "sam", balance: 0.2, weeksToEven: 0 }, true, words)).toEqual({
      key: "share",
      title: "Level with the average",
      meta: [{ text: words('people.person.sinceJoining') }],
    });
    expect(shareLine({ userId: "tom", balance: -0.6, weeksToEven: 0 }, false, words).meta).toEqual([{ text: words('people.person.sinceJoining') }]);
    // Nobody has dealt them anything lately (they've just joined): level.
    expect(shareLine(undefined, false, words)).toEqual({
      key: "share",
      title: "Level with the average",
      meta: [{ text: words('people.person.sinceJoining') }],
    });
  });

  it("counts down to the next skip, and lists the skips held", () => {
    expect(perkLines({ streak: 6, immunityTokens: 1, swapTokens: 1 }, words).map((l) => [l.title, l.meta[0].text])).toEqual([
      ["6-week streak", "Next skip in 2 weeks"],
      ["1 skip", words('people.person.immunityMeta')],
      ["Swap ready", words('people.person.swapMeta')],
    ]);
    expect(perkLines({ streak: 4, immunityTokens: 0, swapTokens: 0 }, words).map((l) => l.meta[0].text)).toEqual([
      "Next skip in 4 weeks",
      words('people.person.noTokensMeta'),
    ]);
    expect(perkLines({ streak: 9, immunityTokens: 2, swapTokens: 0 }, words)[0].meta[0].text).toBe(words('people.person.fullImmunity'));
    expect(perkLines({ streak: 0, immunityTokens: 0, swapTokens: 0 }, words).map((l) => l.title)).toEqual([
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
    // With someone who has left, nobody can mark it: said as House's settle-up says it, whichever way it's owed.
    const left = owingLines({ ...input, transfers: [{ from: "sam", to: "ben", amount: 100 }], personId: "sam", me: "sam" }, words);
    expect(left.map((l) => [l.title, l.meta[0].text])).toEqual([["You owe someone who left £1", words('house.page.gone')]]);
    const theirs = owingLines({ ...input, transfers: [{ from: "ben", to: "sam", amount: 100 }], personId: "sam", me: "sam" }, words);
    expect(theirs.map((l) => [l.title, l.meta[0].text])).toEqual([["Someone who left owes you £1", words('house.page.gone')]]);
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

describe("stakeHistory", () => {
  const h = (row: LedgerRow, john: HistoryRow["john"] = null): HistoryRow => ({ ...row, john });
  const ledger: HistoryRow[] = [
    h(entry("tom", "forfeit", -100, "2026-10", { created_at: "2026-10-20T21:30:00Z" }), { name: "Descale the kettle", outcome: "late" }),
    h(entry("tom", "forfeit", -300, "2026-10", { created_at: "2026-10-18T09:00:00Z" }), { name: "Bins out", outcome: "missed" }),
    h(entry("tom", "payment", 266, "2026-10", { counterparty_user_id: "megan", created_at: "2026-10-12T10:00:00Z" })),
    h(entry("megan", "payment", -266, "2026-10", { counterparty_user_id: "tom", created_at: "2026-10-12T10:00:00Z" })),
    h(entry("sam", "share", 401, "2026-09", { created_at: "2026-10-01T00:05:00Z" })),
    h(entry("tom", "cap_refund", 300, "2026-09", { created_at: "2026-10-01T00:05:00Z" })),
    h(entry("sam", "forfeit", -100, "2026-09", { created_at: "2026-09-08T08:00:00Z" })),
  ];
  const input = { ledger, members: MEMBERS, currency: "GBP" as const, zone: "Europe/London" };

  it("groups the whole house's ledger by month, newest first, each forfeit naming its John", () => {
    const months = stakeHistory({ ...input, me: "sam", whole: true }, words);
    expect(months.map((m) => m.label)).toEqual(["October 2026", "September 2026"]);
    // A payment between two others shows once, without its amount: that's only theirs to see.
    expect(months[0].lines.map((l) => [l.kind, l.title, l.meta, l.amount, l.losing])).toEqual([
      ["late", "Descale the kettle", "Tom, late, Tue 20 Oct", "−£1", true],
      ["missed", "Bins out", "Tom, missed, Sun 18 Oct", "−£3", true],
      ["payment", "Tom paid Megan", words('house.stake.received', { day: "Mon 12 Oct" }), null, false],
    ]);
    expect(months[1].lines.map((l) => [l.title, l.meta, l.amount])).toEqual([
      [words('house.stake.capRefund'), "Tom, Thu 1 Oct", "+£3"],
      [words('house.stake.share'), "You, Thu 1 Oct", "+£4.01"],
      [words('house.stake.aJohn'), "You, forfeit, Tue 8 Sep", "−£1"],
    ]);
  });

  it("shows only yours on Mine, a payment's amount unsigned", () => {
    // The ledger books being paid as coming off your side, which a sign would read as a loss...
    expect(stakeHistory({ ...input, me: "megan", whole: false }, words).map((m) => m.lines.map((l) => [l.title, l.meta, l.amount, l.losing]))).toEqual([
      [["Tom paid you", words('house.stake.received', { day: "Mon 12 Oct" }), "£2.66", false]],
    ]);
    // ...and paying as going back on yours, which would read as a gain.
    expect(stakeHistory({ ...input, me: "tom", whole: false }, words)[0].lines.map((l) => [l.title, l.meta, l.amount])).toEqual([
      ["Descale the kettle", "Late, Tue 20 Oct", "−£1"],
      ["Bins out", "Missed, Sun 18 Oct", "−£3"],
      ["You paid Megan", words('house.stake.received', { day: "Mon 12 Oct" }), "£2.66"],
    ]);
  });

  it("shows a payment you're in once on Whole house, from your side", () => {
    const payments = (me: string) =>
      stakeHistory({ ...input, me, whole: true }, words)[0]
        .lines.filter((l) => l.kind === "payment")
        .map((l) => [l.title, l.amount]);
    expect(payments("tom")).toEqual([["You paid Megan", "£2.66"]]);
    expect(payments("megan")).toEqual([["Tom paid you", "£2.66"]]);
  });

  it("dates entries in the house's zone", () => {
    const late = [h(entry("sam", "share", 100, "2026-09", { created_at: "2026-09-30T23:30:00Z" }))];
    expect(stakeHistory({ ...input, ledger: late, me: "sam", whole: false }, words)[0].lines[0].meta).toBe("Thu 1 Oct");
    expect(stakeHistory({ ...input, ledger: late, zone: "America/Toronto", me: "sam", whole: false }, words)[0].lines[0].meta).toBe("Wed 30 Sep");
  });

  it("is empty for an empty ledger, and names someone who left", () => {
    expect(stakeHistory({ ...input, ledger: [], me: "sam", whole: true }, words)).toEqual([]);
    const gone = [
      h(entry("ben", "payment", 100, "2026-10", { counterparty_user_id: "sam" })),
      h(entry("sam", "payment", -100, "2026-10", { counterparty_user_id: "ben" })),
    ];
    expect(stakeHistory({ ...input, ledger: gone, me: "sam", whole: true }, words)[0].lines.map((l) => [l.title, l.amount])).toEqual([
      [`${words('common.shell.formerHousemate')} paid you`, "£1"],
    ]);
    const paidGone = [
      h(entry("tom", "payment", 100, "2026-10", { counterparty_user_id: "ben" })),
      h(entry("ben", "payment", -100, "2026-10", { counterparty_user_id: "tom" })),
    ];
    expect(stakeHistory({ ...input, ledger: paidGone, me: "sam", whole: true }, words)[0].lines.map((l) => [l.title, l.amount])).toEqual([
      ["Tom paid someone who left", null],
    ]);
  });

  it("dates a forfeit by its John's due day, and orders by the day shown", () => {
    const settled = [
      h(entry("tom", "forfeit", -100, "2026-09", { id: 1, created_at: "2026-10-03T00:05:00Z" }), {
        name: "Water the plants",
        outcome: "late",
        due_at: "2026-09-30T20:00:00Z",
      }),
      h(entry("sam", "share", 100, "2026-09", { id: 2, created_at: "2026-10-01T00:05:00Z" })),
      h(entry("tom", "forfeit", -300, "2026-09", { id: 3, created_at: "2026-10-03T00:05:00Z" }), {
        name: "Bins out",
        outcome: "missed",
        due_at: "2026-09-29T09:00:00.5+00:00",
      }),
    ];
    expect(stakeHistory({ ...input, ledger: settled, me: "sam", whole: true }, words)[0].lines.map((l) => [l.id, l.meta])).toEqual([
      [2, "You, Thu 1 Oct"],
      [1, "Tom, late, Wed 30 Sep"],
      [3, "Tom, missed, Tue 29 Sep"],
    ]);
  });

  it("orders entries made at the same moment by when they were written", () => {
    const tie = [
      h(entry("sam", "cap_refund", 100, "2026-09", { id: 5, created_at: "2026-10-01T00:05:00Z" })),
      h(entry("tom", "cap_refund", 200, "2026-09", { id: 9, created_at: "2026-10-01T00:05:00Z" })),
    ];
    expect(stakeHistory({ ...input, ledger: tie, me: "sam", whole: true }, words)[0].lines.map((l) => l.id)).toEqual([9, 5]);
  });

  it("puts the whole house's shares for a month on one line, yours first", () => {
    const shared = [
      h(entry("tom", "share", 200, "2026-09", { id: 1, created_at: "2026-10-01T00:05:00Z" })),
      h(entry("sam", "share", 401, "2026-09", { id: 2, created_at: "2026-10-01T00:05:00Z" })),
      h(entry("tom", "forfeit", -100, "2026-09", { id: 3, created_at: "2026-09-08T08:00:00Z" }), { name: "Bins out", outcome: "late" }),
    ];
    expect(stakeHistory({ ...input, ledger: shared, me: "sam", whole: true }, words)[0].lines.map((l) => [l.kind, l.title, l.meta, l.amount])).toEqual([
      ["share", words('house.stake.sharedOut'), "You +£4.01, Tom +£2", null],
      ["late", "Bins out", "Tom, late, Tue 8 Sep", "−£1"],
    ]);
    // Someone else's lone share isn't called yours.
    expect(stakeHistory({ ...input, ledger: shared.slice(0, 1), me: "sam", whole: true }, words)[0].lines[0].title).toBe(words('house.stake.sharedOut'));
    // Yours alone keeps its own line and amount.
    expect(stakeHistory({ ...input, ledger: shared, me: "sam", whole: false }, words)[0].lines.map((l) => [l.title, l.amount])).toEqual([[words('house.stake.share'), "+£4.01"]]);
  });
});

describe("standingsKey", () => {
  it("says what the points are, then what the money beside them is", () => {
    expect(standingsKey("week", "stake", words)).toBe(
      "Points for Johns done this week: all of them on time, half if late. The money is where each of you stands this month.",
    );
    expect(standingsKey("month", "pocket", words)).toBe(
      "Points for Johns done this month: all of them on time, half if late. The money is pocket money earned this month.",
    );
    expect(standingsKey("month", null, words)).toBe("Points for Johns done this month: all of them on time, half if late.");
  });

  it("says since you joined is each one's share, with no money", () => {
    expect(standingsKey("joined", "stake", words)).toBe(
      "How far ahead of or behind their fair share of the work each of you is, since you joined.",
    );
  });
});

describe("moneyMonths", () => {
  const h = (row: LedgerRow, john: HistoryRow["john"] = null): HistoryRow => ({ ...row, john });
  const ledger: HistoryRow[] = [
    // Half past midnight in London is the next day there, though it's still the 20th in UTC.
    h(entry("tom", "forfeit", -100, "2026-10", { created_at: "2026-10-20T23:30:00Z" }), { name: "Descale the kettle", outcome: "late" }),
    h(entry("tom", "forfeit", -300, "2026-10", { created_at: "2026-10-18T09:00:00Z" }), { name: "Bins out", outcome: "missed" }),
    h(entry("priya", "forfeit", -300, "2026-10", { created_at: "2026-10-18T10:00:00Z" }), { name: "Wipe the hob", outcome: "missed" }),
    h(entry("sam", "forfeit", -100, "2026-10", { created_at: "2026-10-03T10:00:00Z" }), { name: "Floors", outcome: "late" }),
    h(entry("tom", "payment", 266, "2026-10", { counterparty_user_id: "megan", created_at: "2026-10-12T10:00:00Z" })),
    h(entry("megan", "payment", -266, "2026-10", { counterparty_user_id: "tom", created_at: "2026-10-12T10:00:00Z" })),
    h(entry("sam", "share", 401, "2026-09", { created_at: "2026-10-01T00:05:00Z" })),
  ];
  const months = moneyMonths({ ledger, members: MEMBERS, currency: "GBP", zone: "Europe/London", me: "sam" }, words);

  it("puts each late or missed John on its day in the house's zone, saying whose", () => {
    expect(months.map((m) => m.month)).toEqual(["2026-10", "2026-09"]);
    const days = months[0].days;
    expect(Object.keys(days).sort()).toEqual(["2026-10-03", "2026-10-18", "2026-10-21"]);
    expect(days["2026-10-18"].map((m) => [m.kind, m.line.title, m.meta])).toEqual([
      ["missed", "Bins out", "Tom, missed"],
      ["missed", "Wipe the hob", "Priya, missed"],
    ]);
    expect(days["2026-10-21"].map((m) => [m.kind, m.meta])).toEqual([["late", "Tom, late"]]);
    expect(days["2026-10-03"].map((m) => m.meta)).toEqual(["You, late"]);
  });

  it("tallies who lost what, most first, with their whole name for their picture", () => {
    expect(months[0].people).toEqual([
      { userId: "tom", name: "Tom", fullName: "Tom Reilly", late: 1, missed: 1, lost: "−£4" },
      { userId: "priya", name: "Priya", fullName: "Priya Shah", late: 0, missed: 1, lost: "−£3" },
      { userId: "sam", name: "You", fullName: "Sam Carter", late: 1, missed: 0, lost: "−£1" },
    ]);
  });

  it("keeps the rest of the month in words, and a month with no forfeits has no marks", () => {
    expect(months[0].others.map((l) => l.title)).toEqual(["Tom paid Megan"]);
    expect(months[1].days).toEqual({});
    expect(months[1].people).toEqual([]);
    expect(months[1].others.map((l) => [l.title, l.amount])).toEqual([[words("house.stake.share"), "+£4.01"]]);
  });
});
