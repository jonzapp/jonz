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
   - 3b, money (`20270207090000_money_facts.sql`): settling, closing a
     month, admin changes, claims and undo stop writing forfeit, cap refund,
     share and correction rows; each John's fee is worked out from its
     result (`rule_fee`).
   - 3c, pocket money (`20270208090000_pocket_facts.sql`): each kid's
     earnings worked out from their done Johns (`house_pocket_earnings`),
     by the house's kind and cap and who was a parent when each settled.
4. **Old rows dropped**, with a copy kept (`20270212090000_old_rows.sql`,
   9 December 2026, brought forward from a month later at Glyn's ask): the
   forfeit, cap refund, share and correction rows, pocket earnings
   (`pocket_earnings`), and what an engine from before still sent
   (`deal_week`'s `p_shares`, `admin_reset`'s `p_forfeits`, `close_month`'s
   `p_entries`). Week shares from before part 3 stay: they are what those
   deals worked out, and can't be worked out again.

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
  part let off with its Johns (each John let off gives its own sharers back
  their share of it, in the house's pool and its group's; a John dealt before
  part 3a, with no sharers kept, takes its part off everyone's share of its
  week alike, as it always did); each John's points to whoever did it (its
  holder, coverer or claimer, or its crew), open ones included, missed and
  let-off ones not. Standing is where you started plus the work less your
  share, against the average of the people home in the week that starts on
  the day asked about.
- **What a John costs**: the late fee for a late John, the missed fee for a
  missed or covered one, by the rules in force when it was due (not today's),
  and nothing when the house hadn't the Pass then or its week was skipped
  (`rule_fee`). Its month is its due day's, in the house's time zone then. A
  month an admin let off costs nothing, whenever it was let off: one let off
  after it was split hands its money back in that month, and what anyone
  paid stays paid (since part 3b; before, the ledger kept such a month's
  money, as the admin changes did by writing it back as corrections).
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

### Only facts for money (part 3b)

Nothing writes money but a payment. Settling writes each John's result,
closing a month writes its date (`month_closes`), letting a month off writes
that (`month_let_offs`), and an admin's change, a claim on a missed turn or
an Undo changes the John's result, who did it or the week; the ledger works
the money out from those (`house_ledger_fees`, `house_ledger_months`).
`rule_fee(john)` is a John's fee by the rules and Pass when it was due, and
nothing in a skipped week; `forfeit_of(john)` is what its holder pays, that
fee or nothing in a month let off. The reset sheet's preview, the refusal to
claim a missed turn once its month is split (`month_shared`) and Undo's reach
read them. The clock closes each month something cost money in, once nothing
due in it is still open.

So an admin's change to a split month moves what everyone owes at once, as
the ledger splits the month again; there is no correction to write, and
`correct_forfeit`, `correct_money`, `add_correction` are gone. Two things
read the same everywhere now: a month let off is let off whenever it was
(before, one let off after its split kept its money in the ledger while the
admin changes handed it back as corrections), and a skipped week's Johns
cost nothing, also ones already late or missed when it was skipped (before,
the skip deleted their forfeits). Neither had happened on the live house
(8 December 2026: no skipped weeks, no months let off), so nobody's money
changes.

While Vercel and Supabase catch up with each other, an engine from before
still sends forfeits to `settle_assignments`, a month's entries to
`close_month` and the fees to `admin_reset`; they are ignored. A database
from before writes rows nobody reads. The rows already written stay until
part 4.

### Old rows gone (part 4)

`ledger_entries` keeps payments only (its kind can't be anything else), and
`pocket_earnings` is gone. What they held first went to the `archive`
schema (`archive.ledger_entries`, `archive.pocket_earnings`), which nothing
in Jonz reads and no signed-in person can reach; on the live database that
was 14 forfeits, 1 cap refund and 2 shares, and no pocket money. `deal_week`
takes only each John's sharers, `admin_reset` and `reset_crew` no fees, and
`close_month` only its month.

`week_shares` and `week_group_shares` stay, unwritten: a week dealt before
8 December 2026 keeps the shares its deal worked out, as its Johns don't
keep who shared them. Re-dealing such a week (this week, only until 14
December 2026) drops them for its new Johns' sharers, and Undo puts them
back.

`ledger_entries` keeps its name, so the app's table reads stay as they are.

### Admins change any month

With nothing stored to rewrite, an admin's Undo reaches a month already
split as it reaches an open one (Glyn, 9 December 2026:
`20270213090000_undo_any_month.sql`): a tick, a cover, a change to who did
it, a skip used, a payment, a role or a reset, with the limits that have
nothing to do with the month as they were (a reset whose Johns were ticked
or flagged since, a tick under dispute). What anyone owes for that month
moves at once and payments already made stay, as for a change there
(above). A week's reset (Reset this week, one person's week, re-deal) is
still for a week not yet finished: reopening a finished week's Johns would
only miss them again. A finished week's John changes one at a time (Fix the
result, Change who did it), and a finished week can be skipped.

### Pocket money worked out (part 3c)

In a family, each John a kid did that pays something earns it once it
settles done, up to the family's cap a month, in the month it was due.
Until now a trigger wrote each earning (`pocket_earnings`) as the John
settled, by the house and the kid's role that day. Now
`house_pocket_earnings(house)` works them out on every read from the facts:

- each John settled done and what it pays (`assignments.pay_minor`), and
  whoever did it (`covered_by`, else its holder);
- the house's kind and cap when it settled: `house_rule_changes` now keeps
  `kind` and `pocket_cap_minor` beside the money rules;
- whether they were a parent then: `member_roles` (new, server only) keeps
  each person's role from each moment it changed, also after they leave;
  `role_at(house, person, moment)` reads it.

The cap fills in the order Johns settled. `house_pocket` and Paid
(`pay_pocket_money`) read it; payments (`pocket_pays`) stay as they are.

Two things change, both towards what happened: a John that stops counting
(an Undo, an admin's change) frees its part of the cap for later Johns that
month (before, they stayed short), and a John's pay changed after it settled
counts as changed. No family house had earned anything on the live database
(8 December 2026), so nobody's pocket money changes. Kind, cap and roles
before this part are kept from what they were then: a house's kind and cap
as they are now, and roles from the role changes the house kept.

### The side-by-side check (parts 1 to 3a)

Until part 3b, `ledger_check(house, day)` (server only) listed where the
ledger and the stored rows disagreed, and `supabase/checks/ledger.sql` ran it
over every house. In the db tests, made-up houses played through the engine
agreed to the penny (covers, claims, roll calls with someone missing, a
member leaving before or after a month's split, a fee changed after a month,
a skipped week, a month let off, and payments), apart from the odd penny of
an admin's correction after a split, which the ledger put on whoever its new
split gave it to. Run read only on the live house on 8 December 2026, after
#333 merged, it found no differences at all, so no carried-over lines were
needed. With no rows written from part 3b it went; the db tests now check the
Stake's rows against core's own working (`settleMonth`) from the facts.

### The ledger's tests

`apps/api/tests/db/ledger-*.test.ts` hold the ledger to what happened, over
time: an admin's changes to a month already split (again and again, back to
where it started, the odd penny by the month's turn, a covered John, money
already paid and paid back), a month let off after its split, skipped weeks
(one across two months too), Undo of every kind of change; the fees and the
Stake by the rules then, the House Pass lapsing, the time zone moving a John
into another month; people moving in and out before and after a split; group
pools, on-call flags and their extra times, early turns; pocket money by the
cap and the parent at the time. Each checks the Stake against an
independent model worked out from the facts alone
(`tests/support/ledger-model.ts`: who shared each month, each fee by the
rules then, then core's `settleMonth`), and each week's shares against its
Johns' sharers, person by person. `ledger-random.test.ts` plays made-up
houses at random, from fixed seeds, through all of that, with admins'
changes and their Undo, checking after every step.

They found one bug, fixed in `20270209090000_let_off_by_sharers.sql`: a John
let off took its points off everyone's share of its week alike, so letting
off a group's John took part of the others' share and left the group's pool
owing. And one gap: what someone who moved out owed, or was owed, stayed on
Settle up for good, since only a payment between two people living here
could be marked. Glyn: "Do what Splitwise does" (below).

### Split the Pass

The House Pass's cost is a fact too ([house-pass.md](house-pass.md), "Split
the Pass"): `pass_payments` keeps what its buyer paid, and
`house_rule_changes.splits_pass` whether the buyer splits it.
`house_pass_costs(house)` spreads each payment over the months it pays for
(a year in twelve parts, a month in one, in the house's currency, up to this
month), and `house_ledger_pass(house)` splits each month's part between the
month's sharers (`house_month_sharers`, the same people as its forfeits'):
each owes the buyer the part divided by how many share, rounded down, and
the buyer is owed what they all owe. Only in a housemates house that splits
it at the month's end, with the buyer among the sharers and someone else to
share it. `house_ledger_money` adds those lines to each month's net, so
Settle up, `confirm_payment` and leaving read them; `house_ledger_rows`
gives one line a person a closed month (kind `pass`, id
`pass:<month>:<buyer>`), and `house_stake` a `pass` row each, the buyer as
counterparty. The clock closes a month with a Pass part in it as it closes
one with a fee.

### Settling up with someone who moved out

As in Splitwise, a balance with someone stays theirs until it's settled,
and it can be marked from this side (`20270210090000_pay_with_leavers.sql`):

- Whoever they paid marks it received, as with anyone (`confirm_payment`
  takes a payment from anyone in `past_members` too). They pay directly,
  never through the house's Splitwise.
- What you owe someone who moved out, who can't mark it here, you mark
  paid yourself: Settle up's "Mark £2 paid" (`confirm_payment` with
  `p_to`, only to someone who moved out and hasn't moved back). Its move
  keeps `sent` and who it was with, so History says "You paid Ben £2" and
  Undo works as for any payment.
- Between two people living here only the one paid marks it, as before.
  Never more than either is owed.
- Leaving yourself waits until what you owe is marked paid
  (`20270211090000_settle_before_leaving.sql`, `settle_first`); an admin's
  Remove, the moving-out day and deleting an account don't, so the rest of
  this still matters (docs/specs/moving-on.md).

## Edge cases

- A house with no weeks yet: no points, nothing to compare.
- A house of one: nothing is kept, every forfeit comes back.
- Someone who left: their lines stay, they have no standing, and they share
  only in months split while they lived here.
- A week dealt before part 3 keeps its stored share as its dealt line; it
  can't be split back into its Johns exactly.
- Group pools (`house_group_balances`) read the sums from part 3a.
- A kid made a parent keeps what they earned as a kid; a family turned
  housemates keeps its months as they were.

## Platforms

Database and /v1 only; nothing on screen changes in part 1. Part 2 changes
what the app's screens read from, not how they look (above).

## Done when

- [x] Part 1: facts, ledger, read and check, agreeing with today's sums on
      the made-up houses; the live check run read only after merging.
- [x] Part 2: every reader on the ledger, screens unchanged; pictures in
      the PR.
- [x] Part 3: only facts written.
  - [x] 3a: `john_sharers`; week shares no longer written or patched.
  - [x] 3b: money rows no longer written (but payments).
  - [x] 3c: pocket money worked out.
- [x] Part 4: old rows dropped, a copy kept.
