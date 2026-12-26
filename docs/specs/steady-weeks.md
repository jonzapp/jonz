# Steady weeks

The old deal handed out the whole John list every week, however long it was,
and a week dealt part-way through crammed every John whose day had gone into
the next 24 hours. On 30 October 2026 a new house got six Johns and a week on
call in one go, four of them due at the same minute. Steady weeks replaces it
with one deal for every house, in one of two modes, with a points budget and
preferences each person can set. Chosen on 30 October 2026 ("Lighter weeks",
built as one pull request with one migration).

## What it does

- **How you share Johns** (House rules, Workload, admins; asked once in
  Describe your house when a new house's first list is in):
  - **Smart** (suggested): turns planned from points, who did what recently
    and everyone's preferences. Nobody gets the same John twice running.
  - **Classic**: each John has its own order of turns and goes round everyone
    the same way each time.
- **Effort each week**: Light 2, Usual 4 or Busy 6 points each, or no limit
  (the old deal). Each size says what it does to this house's own list: how
  many Johns each, how many of the weekly ones keep their week, and how often
  the rest come ("About two each. 4 of your 6 weekly Johns come round every
  week, the rest about every 2 weeks."). The one that fits is marked
  Suggested: the smallest that keeps at least three quarters of the list on
  its own schedule, or Busy when none does. A list where a John would come
  round more than three times less often than it's set to, even on Busy, is
  called too long. A new house starts on Usual; a house that already existed
  keeps no limit until an admin picks.
- **The John list says how often a John really comes.** Once a house has had
  a deal, a John its effort brings round less often than it's set to says so
  on its row, in its schedule's place ("Thu 21:00, about every 2 weeks", or
  "most weeks"), and the John it opens says why ("On your house's effort, it
  comes round about every 2 weeks."). It's worked out as the sizes' words
  are, by running the list forward half a year (`realPaces`). On-call Johns
  and Johns that keep their day never wait, and one rarer than about every 5
  weeks isn't judged: half a year holds too few of its turns.
- **One a day.** Everyone home is owed one John of their own, even one bigger
  than their budget, and after that a John goes to someone only if it fits.
  Johns go to the nearest free day that suits the person, then the nearest
  free day, and only then a day that already has one.
- **Keep its day** (John editor): bins night stays on its night, and is
  always dealt whatever the budget. An on-call John has no day to keep.
- **Always someone on call.** An on-call John never waits for the budget
  either: one person has it every week, and the points it usually takes
  count toward their budget, so they're handed less of the rest. It doesn't
  use up the one John of their own that everyone is owed, and it goes to
  someone else the week after, as other Johns do. Only when everyone who
  shares it is away is nobody on call.
- **Waiting their turn.** A John that doesn't fit waits for next week and
  goes ahead of the rest the week after. It merges with its next turn, so it
  never doubles up and is never skipped. Week lists them ("Nothing silently
  disappears").
- **Fresh starts.** A week dealt part-way through (the first deal, an admin's
  re-deal) only uses the days still to come; a John that keeps its day whose
  day has gone sits the week out. Someone who joins mid-week starts the next
  Monday, level with the people at home (their balance starts at the
  average of those people's), instead of owing a week already under way.
- **Preferences** (House, You, Preferences), all optional: days that suit
  me, my best time (morning, afternoon or evening), and for each John Rather
  do, No preference or Rather not. They change when you get a John and the
  order of turns; everyone still does their full share.
- **Plan it** (Today's next John and the John sheet): one tap plans your
  John at your best time on the latest day before it's due, with Undo;
  Change picks another day and time or clears it. The reminder comes then
  instead of "due tomorrow" and "due soon". It moves nothing else.
- **Week** shows, in Smart, "Ada had it last" on each John and
  Whose turn next; in Classic, whose turn it is this week and the next two
  ("Next week", "Week of 16 Nov"). The next two weeks are worked out by the
  same deal with the same inputs when the week is dealt and kept on the week,
  so they match what the next deal does unless something changes.
- **Asking to swap.** When your John is one you'd rather not and a housemate
  would rather do it, Today offers "Ada would rather do it, Swap it for her
  Kitchen, 2 pts, [Ask Ada]". Ada gets a push and a card on her Today with
  Swap and No thanks. If she says no or doesn't answer by the end of the day
  (the house's zone), it stays yours. No swap token: it's hers to agree to.

### The rules, and why

The deal is `@app/core` `steady.ts`, pure and deterministic; its header has
every rule. In short:

- **Order.** Missed Johns coming back or handed on first, then Johns that
  keep their day or are done together and on call, then Johns that have
  waited two weeks, then the rest by how late they are for their own schedule. Fair-shares balances (#24,
  #26) still come from what is dealt, so a waiting John lowers everyone's
  share alike.
- **On call never waits.** Until 26 December 2026 an on-call John waited for
  the budget like any other, so in a busy week nobody was on call, and Today
  hid the row with Needs doing: a full bin had no way in (the review by the
  app's goals, 21 December 2026, improvement 1). Now it always goes out.
  Run over half a year on Usual with two to five people, no other John comes
  round more than about four days later for it.
- **Missed.** A missed John comes back once to whoever missed it, in the
  first deal after the miss is final. Missed again, it goes on to someone
  else home who shares it (its "Why?" says who missed it twice). Missed
  after that, or with nobody else to take it, it waits for its usual turn.
  So one turn is missed three times at most, and a John nobody does stops
  coming back week after week (Glyn, 2026-11-29: "Back once, then the next
  person"). A miss still counts for nobody, so whoever missed it is behind
  and is handed more. The rule is `repeat.ts` `afterMiss`; `steady-deal.ts`
  `lastTurns` reads which miss is still to be answered, so a John due on
  the week's last day, not yet missed when the next week is dealt, comes
  back the week after like any other.
- **Behind or ahead** is measured against the average balance of the people
  home that week. Someone away for weeks falls behind at the make-up rate,
  and counting them would make the people at home look ahead and be handed
  less, or a week off (Glyn, 2026-11-29: "Compare only people at home").
  They catch up once back, as before.
- **Smart** gives everyone a target (the budget, up to half again for someone
  behind, half less for someone ahead), lets whoever is furthest behind
  choose first, and never hands the same John twice running unless they'd
  rather do it, they're well behind, or it has waited two weeks.
- **Classic** plans each John's order of turns so each week's points split
  evenly. Whoever's turn it is may go up to half the budget over (Glyn,
  2026-11-12: the budget is a guide, not a hard limit); away or fuller than
  that, the next in line with room does it and they stay first. Someone new
  joins the back of every order they share.
- **Pools.** A group's Johns are balanced within the group, and the whole
  house's Johns across everyone. Each member's balance is split by pool (the
  whole house, and each group they're in now); Smart picks who gets a John
  by how far behind they are in that John's pool, so a group's Johns never
  cut anyone's share of the rest. The budget still caps the whole load.
  A cover by someone outside the group counts toward their whole-house
  balance; someone who leaves a group takes their balance there into their
  whole-house balance; someone who joins starts at 0 in the group's pool.
  Tests: `steady-pools.test.ts` (Glyn's main-floor bathroom example).
- **Over months.** `steady-long-run.test.ts` runs a year of someone who
  never does a John, a John nobody does, and a three-month trip
  (`steady-houses.ts`: "Ada never cleans the oven", "An oven nobody cleans",
  "Away for three months"), and checks what the house gets done, not only
  each week's rules. They came out of the game logic review of 29 November
  2026, which found every weekly rule holding while the house did far less.
- Research behind it (implementation intentions, fresh starts, choice, small
  wins) is in the Lighter weeks design, `johns-load/lighter-weeks.html`.

### Changing the day the week starts on

An admin can change the day the week starts on in House rules at any time.
Until 29 November 2026 the new day took hold at once: the clock looked for a
week starting on the new day, found none, and dealt a second week over the
one still running, so everyone got a second lot of Johns (the game logic
review of that day, finding 4). Now:

- **The week in hand runs to its end as it is.** The house keeps its day
  while a week is running, so that week, its days and everything read
  against it stay put. The day asked for waits. Rules says so under the
  picker ("This week runs to its end as it is. After that, weeks start on
  Thursday.") and on its own row ("After this week: Thursday").
- **The next week starts on the new day nearest to that end.** If the new
  day fell in the last three days of the old week, its week is dealt the
  moment the old week ends, on the days still to come, like any week dealt
  part-way: Monday to Sunday gives one week a day short. Otherwise the house
  waits for the new day to come round, at most three days with nothing dealt:
  Monday to Thursday gives three quiet days, and Today and Week say "The
  next week starts on Thursday." From then on every week begins as the one
  before it ends.
- **Picking the day it already is drops a change that was waiting.** The
  form opens on the day that was asked for, so saving another rule keeps it,
  and Ask Jonz's card does the same.
- **With no week running the new day is the house's day at once**: before
  the first deal, or after a week has ended with nothing dealt since.
- **Moving to another time zone waits for nothing.** The week in hand is
  never dealt again, and the next is dealt when the new zone's day begins,
  up to about half a day early or late, once.

A John on every other week (or every third) counts its weeks by the calendar,
so at the change it may come a week early or a week late, once. An admin who
deals by hand in the quiet days (the API's `deal_week`; the app shows no
button for it) gets the new day's week there and then, on the days still to
come.

## Inputs and outputs

- Migration `20261103090000_steady_weeks.sql`:
  - `houses.deal_mode` (`smart` | `classic`, default `smart`) and
    `houses.deal_budget` (0, 2, 4, 6), admins update them.
  - `johns.keeps_day` (never on an on-call John).
  - `members.suits_days`, `best_time`, `rather` (John id → 1 or -1), written
    only by `save_prefs(p_house, p_days, p_best_time, p_rather)`.
  - `assignments.planned_at`, written by `plan_john(p_assignment, p_at)`;
    cleared when a John changes hands.
  - `weeks.turns` (Classic's orders), `weeks.waiting` (John id → weeks
    waited) and `weeks.ahead` (the next two weeks: `[{startsOn, johns}]`),
    written by `deal_week(…, p_state)`.
  - `swap_offers` (only the two people in an ask can read it), written by
    `offer_swap(p_mine, p_theirs)` and `answer_swap(p_offer, p_accept)`.
- Migration `20270108090000_group_pools.sql` (server only):
  `week_group_shares` (each week's share of each group's Johns, per person,
  written by the deal after `deal_week`) and `house_group_balances(p_house,
  p_before)` (share and work per group). The deal splits each balance into
  pools with them: each group someone is in now, and the whole house for the
  rest. Weeks dealt before it count as the whole house's.
- Migration `20270109090000_group_pools_read.sql`: housemates read both
  (`weeks:read`), as they read `week_shares`, through the `house_group_balances`
  operation (`GET /v1/houses/{houseId}/group-balances`, and so an MCP tool).
  Only the server writes group shares. The guide, the rules sheet, Ask Jonz's
  fair shares read and the MCP server's instructions all explain the pools.
- Migration `20270120090000_week_start_waits.sql`: `houses.next_week_starts`
  (1 to 7, never the day the house is on; null when nothing waits), kept by
  the `hold_week_start` trigger on every change of `week_starts`, so Rules'
  form, the API and the column itself all wait the same way. Nobody is
  granted the column. The clock takes it up in `takeUpWeekStart`
  (`lib/engine/deal-week.ts`) by core's `weekTurn`, which also says whether
  a week may be dealt at all (`dealsNow`: never one that began more than
  three and a half days before the last one ended).
- `offer_swap on /v1` with `SwapAskRequest {mine, theirs}` answers
  `SwapAskResponse {ok, offerId}` and pushes the housemate asked. A bad body is
  400 "Say which two Johns to swap."; refusals are 409 in words.
- Refusals: `bad_prefs` (a day, time or John that isn't one), `plan_time`
  (a plan outside now to the week's end), `not_your_john`, `already_settled`,
  `not_swappable` (not both open this week, or a flag, or they wouldn't rather
  do it), `already_asked` ("You’ve already asked about that John today."),
  `swap_gone` ("That ask has run out, so the Johns stay as they were."), and
  `not_found`, each in words in `errors.ts`.

## Edge cases

- A list too long for even Busy says so, and how many points a week it asks.
- Someone away keeps their part by the house's make-up rate; a John they'd
  have had goes to someone home, or waits.
- A group's John goes only to the group's members; a John nobody home shares
  waits.
- An ask whose John has been ticked, swapped or handed over is no longer
  offered, and answering it says it has run out.
- Clocks changing: Plan it's times and the week's days are in the house's own
  zone.
- Switching modes takes effect at the next deal; Classic plans its orders
  then.
- Changing the week's start day waits for the week in hand; see "Changing the
  day the week starts on".

## Platforms

The same on iOS, Android and web. Plan it's reminder is a push, so with
notifications off it only shows on Today.

## Done when

- [ ] An admin picks Smart or Classic and a budget in House rules, and Describe
  your house asks the mode once for a new house.
- [ ] A week dealt on a Thursday puts nothing due in a pile tomorrow.
- [ ] A John that doesn't fit shows under Waiting their turn and goes out the
  next week.
- [ ] Preferences save as they're picked and move days and turns.
- [ ] Plan it is one tap, with Undo, and the reminder comes at the planned time.
- [ ] Week shows whose turn is next (Smart) or the next two weeks (Classic).
- [ ] Changing the week's start day mid-week deals nothing over the week in
  hand, and the next week starts on the new day.
- [ ] A swap ask reaches the housemate, Swap swaps the Johns, and No thanks or
  the end of the day leaves them be.
