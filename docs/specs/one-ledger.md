# One ledger for points and money

Glyn, 8 December 2026: "there should be a master ledger and we should
compute it every time when it comes to points accumulated or lost and money
paid out, we can make a new api method that does this in a more managed way
but this needs to happen to allow for changes to happen and reflect
correctly", and "This might mean schema changes". He picked "Build it as
planned" from the plan doc, https://claude.ai/artifact/RHFqhVVbVjgdFCoqvqXFtN.

## What it does

The database keeps what happened (the facts), and one function works out the
whole ledger from them every time anyone looks: a line for everything that
moved someone's points or money, and each person's totals as the sums of
those lines. Changing history means changing a fact, and the next read is
right everywhere, a month already split included.

It comes in four pull requests, each merged on green, one migration at a
time:

1. **The ledger beside today's sums** (this one,
   `20270204090000_one_ledger.sql`). The facts the ledger needs and nothing
   kept until now, the ledger itself, its read on /v1, and a side-by-side
   check against today's sums. Nobody sees a change.
2. **Every reader moves over**: the deal, House, the Track record and its
   Where it comes from, the month sheet, Stake, Settle up, Ask Jonz and the
   MCP's own words. Screens look the same.
3. **Only facts are written**: settling, closing a month, admin changes,
   undo, flags and early turns write facts and nothing worked out.
   `john_sharers` (who shares each John's points) comes here, written by the
   deal, flags and early turns, so a week's share becomes a sum of its
   Johns.
4. **Old rows dropped**, a month later, with a copy kept: week shares, the
   forfeit, cap refund, share and correction rows, pocket earnings.

## Inputs and outputs

### The facts added (part 1)

- `house_rule_changes`: the house's money rules from each moment they
  changed (time zone, stake, late and missed fees, the House Pass's plan and
  end). Filled from each house's start and every change the Rules page
  posted (events of kind `rules`), then kept by a trigger on `houses`. The
  Pass's past was never kept, so every filled row carries the Pass as it is
  today: right for any house whose Pass never lapsed and came back, which is
  every house so far. Server only.
- `past_members`: everyone who lived in a house and left, from when to when,
  and where they started. Filled from `moves` and an admin's removals
  (`house_actions` of kind `remove`, which kept when they joined); someone
  whose joining wasn't kept is taken to have joined with their first John
  there. Kept from now on by a trigger as each member goes (not when the
  house or their account is deleted). Server only.

### How the ledger works things out

- **Points**, as `house_balances` adds them up, in weeks that weren't
  skipped: each week's share as the deal wrote it (`week_shares`), less the
  part let off with its Johns; each John's points to whoever did it (its
  holder, coverer or claimer, or its crew), open ones included, missed and
  let-off ones not. Standing is where you started plus the work less your
  share, against the average of the people home in the week that starts on
  the day asked about.
- **What a John costs**: the late fee for a late John, the missed fee for a
  missed or covered one, by the rules in force when it was due (not today's),
  and nothing when the house hadn't the Pass then. Its month is its due
  day's, in the house's time zone then. A month an admin let off before it
  was split costs nothing; one let off after keeps its money.
- **A month's split**, penny for penny as core's `settleMonth`
  (`packages/core/src/stake.ts`, ported to SQL as `ledger_month` and tested
  against it on random months): the cap in force at the month's end, a
  covered John's fee to its coverer and a no-show's to those who did it, the
  rest shared between the people who lived here when the month was split and
  had moved in before it ended (who lives here now, for a month not yet
  split), in the order they moved in, the odd pennies starting a place
  further on each month.
- **What's still owed**: every split month plus payments.

### The read

`GET /v1/houses/{houseId}/ledger` (operation `house_ledger`, for anyone who
may see the house's weeks and money), with optional `from` and `to` (days in
the house's time zone) and `userId`:

```json
{
  "from": null,
  "to": "2026-12-09",
  "lines": [
    { "id": "john:…", "kind": "late", "at": "2026-11-03T09:12:00+00:00", "weekOn": "2026-11-02", "month": "2026-11",
      "john": { "assignmentId": "…", "johnId": "…", "name": "Bins out" },
      "people": [ { "userId": "…", "points": 2, "money": -300 } ] }
  ],
  "people": [
    { "userId": "…", "livesHere": true,
      "points": { "start": 0, "share": 40, "done": 36, "standing": -3.5 },
      "money": { "months": { "2026-11": -300 }, "stillOwed": -150 } }
  ],
  "closedMonths": ["2026-11"]
}
```

A line's kind (`LEDGER_LINE_KINDS` in `packages/core/src/domain.ts`):
`dealt` and `share_let_off` (a week's share), `open`, `done`, `late`,
`missed`, `covered`, `claimed` and `let_off` (a John), `month_let_off`,
`cap_back` and `split` (a month), `payment`. Lines are those from `from` up
to `to`; totals are as at `to` (tomorrow when left out, so this week counts as
it stands), from the beginning. Money is in pence or cents.

Connected assistants get the read now, as they get every house read; Ask
Jonz reads it in part 2, when its balances and Stake reads move over.

### The side-by-side check

`ledger_check(house, day)` (server only) lists where the ledger and today's
sums disagree for one house: each person's share, work and standing against
`house_balances`, each split month against its stored rows (forfeits, cap
refunds, shares, corrections) and each month not yet split against its
stored forfeits and corrections. Empty means they agree.
`supabase/checks/ledger.sql` runs it over every house, read only.

In the db tests, made-up houses played through the engine agree to the
penny: covers, claims, roll calls with someone missing, a member leaving
before or after a month's split, a fee changed after a month, a skipped
week, a month let off, and payments. Run over every house the whole db
suite builds (692 tests, 8 December 2026), the only differences were the
penny below and houses whose tests write rows the engine never would (a
month closed without its split, an outcome set without settling, money
rows inserted by hand). Where they disagree, the ledger is the one that's
right, and part 2 turns each difference into a carried-over line so
nobody's money moves on the day:

- **An admin's change to a split month** (since 8 December 2026) writes the
  difference as corrections, the odd penny to whoever comes first; the
  ledger splits the month again, so a penny can land on someone else. Older
  corrections went into the month that was open then.
- **A fee changed between a John's due time and when it settled**, or the
  Pass ending in between: today charges the fee at settling, the ledger the
  fee when it was due.
- **A cap**: corrections never pass through the cap; the ledger applies it.

## Edge cases

- A house with no weeks yet: no points, nothing to compare.
- A house of one: nothing is kept, every forfeit comes back.
- Someone who left: their lines stay, they have no standing, and they share
  only in months split while they lived here.
- A week dealt before part 3 keeps its stored share as its dealt line; it
  can't be split back into its Johns exactly.
- Group pools (`house_group_balances`) and pocket money are worked out as
  today until parts 2 and 3.

## Platforms

Database and /v1 only; nothing on screen changes in part 1.

## Done when

- [x] Part 1: facts, ledger, read and check, agreeing with today's sums on
      the made-up houses; the live check run read only after merging.
- [ ] Part 2: every reader on the ledger, screens unchanged.
- [ ] Part 3: only facts written; `john_sharers`.
- [ ] Part 4: old rows dropped, a copy kept.
