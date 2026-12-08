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

1. **The ledger beside today's sums** (`20270204090000_one_ledger.sql`,
   #333). The facts the ledger needs and nothing
   kept until now, the ledger itself, its read on /v1, and a side-by-side
   check against today's sums. Nobody sees a change.
2. **Every reader moves over** (`20270205090000_ledger_readers.sql`): the
   deal, House, the Track record and its Where it comes from, the month
   sheet, Stake, Settle up, Ask Jonz and the MCP's own words. Screens look
   the same.
3. **Only facts are written**: settling, closing a month, admin changes,
   undo, flags and early turns write facts and nothing worked out. It comes
   as three smaller PRs, one migration each:
   - 3a, points (`20270206090000_john_sharers.sql`): `john_sharers` (who
     shares each John's points), written by the deal, flags and early
     turns, so a week's share becomes a sum of its Johns.
   - 3b, money: settling, closing a month, admin changes and undo stop
     writing forfeit, cap refund, share and correction rows.
   - 3c, pocket money worked out from the kids' done Johns.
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
  skipped: each week's share, the sum of its Johns' sharers (part 3a), less the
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

Connected assistants get the read as they get every house read. Ask Jonz
reads it as `ledger(who, month)`: one person's lines for a month and their
totals, so it can say where any point or penny came from.

### Every reader on the ledger (part 2)

The reads keep the shapes they had, so the app, the phone app and connected
assistants carry on as they were; inside, each one comes from the ledger:

- `house_ledger_points(house)` (server only) is the one place points lines
  are worked out: each week's share (`dealt`, `share_let_off`) and each
  John's work, per person. `house_ledger_standings(house, day)` adds them up
  into the standings the deal has always gone by, and `house_balances` (what
  the deal, House and the month's Table read) is now those standings.
- `house_ledger_money(house)` (server only) is each person's money: every
  month's net and what they still owe or are owed (split months and
  payments). `confirm_payment` checks the amount against it.
- `house_stake` gives the same rows as before (forfeits, cap refunds, shares,
  payments, newest first), built from the ledger's lines; ids are numbered
  by time.
- `house_record` also carries each week's and each John's points lines, and
  the Track record's Where it comes from adds those up instead of working
  points out again in the app.
- `ledger_check` now compares money only, since balances are the ledger.

One thing looks different, on purpose: after an admin changes a John in a
month already split, the month's sheet shows the month worked out again
from what happened, where it used to keep its first split and add a
Correction line for each person. Everyone's total is the same either way.
The pictures (one house shot with the old readers and the new) are in the
PR.

### Who shares each John's points (part 3a)

`john_sharers` keeps, for each John dealt, flagged or done early, who shares
its points and how much each (and `group_id`, the group's pool it counts in,
none for the whole house's or a flag, as flags always counted). It is written
once: the deal sends each John's sharers (core `johnShares`, the part of
`weekShares` that is one John), a flag (`open_flag`, `add_on_call_times`) and
an early turn (`claim_next_turn`) write their own. Server only.

A week's share is the sum: `house_week_shares(house)` (and
`house_week_group_shares(house)` for the groups' pools), server only, give
what a week dealt before part 3 kept (`week_shares`, `week_group_shares`)
plus each person's share of each John since, to the penny as the deal always
kept a week's. The ledger's points lines, `house_group_balances` (now a
checked `security definer`, as `house_balances`), the Table's recent shares,
the Track record's shares and the room left to claim all read the sums.

So taking a flag or an early turn back (undo, removing a flag, an admin's
change to a week) takes its share with it, and nothing patches a share any
more. Undoing an admin's change puts each John's sharers back with it.

Moving over: every flag and early turn already made moved out of its week's
share into its own rows (its points over its sharers, to the penny, as it
was added; only what was there moves), so nobody's points change. On the
live house (8 December 2026) that is 30 flags, all there to move. A week
dealt before keeps its stored shares for its dealt Johns. While Vercel and
Supabase catch up with each other, an engine from before sends the week's
shares whole and `deal_week` keeps them as it did; a database from before
gets them too, and the engine then saves the groups' part as before.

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
right. Run read only on the live house on 8 December 2026, after #333
merged, the check found no differences at all, so part 2 needed no
carried-over lines. The differences it can find:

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
- Group pools (`house_group_balances`) read the sums from part 3a; pocket
  money is worked out as today until part 3c.

## Platforms

Database and /v1 only; nothing on screen changes in part 1. Part 2 changes
what the app's screens read from, not how they look (above).

## Done when

- [x] Part 1: facts, ledger, read and check, agreeing with today's sums on
      the made-up houses; the live check run read only after merging.
- [x] Part 2: every reader on the ledger, screens unchanged; pictures in
      the PR.
- [ ] Part 3: only facts written.
  - [x] 3a: `john_sharers`; week shares no longer written or patched.
  - [ ] 3b: money rows no longer written.
  - [ ] 3c: pocket money worked out.
- [ ] Part 4: old rows dropped, a copy kept.
