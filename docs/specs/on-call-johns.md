# On-call Johns

Some Johns don't fall due on a day. The bins need taking out whenever
they're full, which might be twice one week and four times the next. An
on-call John has one housemate on call for the week; anyone flags it when it
needs doing, and the flag lands on that housemate's Today, due a set time
later. Chosen on 27 October 2026 as option A ("flag it") of the on-call
proposal. Rewarding someone for covering another housemate's John is a
separate feature.

## What it does

- In the John editor, an admin picks **When: On a day** (as now) or **On
  call**. An on-call John has **Do it within** (2, 4, 8, 12, 24 or 48 hours;
  12 by default) and **About how often** (1 to 7 times a week; 2 by default),
  which only weighs it in the deal.
- Each deal puts one sharer **on call** for the week by fair shares, counting
  the John as points × about how often. It never waits for the house's effort
  budget, so someone is on call every week, and never the same person twice
  running while someone else who shares it is home (unless they'd rather do
  it, or are well behind). See [steady-weeks.md](steady-weeks.md). Nobody is handed an assignment for it
  up front, and the stored shares leave it out.
- **Today** has an **On call** section: each on-call John with who has it and
  how many times it's been flagged this week. Anyone taps **Needs doing** to
  flag it. Whoever is on call sees **Done it** instead, which flags and ticks
  it at once (a photo John is only flagged, then ticked with its photo).
- A flag is an ordinary assignment for whoever is on call, due the John's
  window after it was raised, with the John's points. Raising it adds its
  points to every sharer's share, split as any John is. It is ticked, checked
  by housemates, late and forfeited like any other John, and shows on the
  Wall ("Cal flagged Bins for Ben.").
- Flagging a John that's already flagged hands back the open flag.
- **A Done it counts once.** For 10 minutes after one, the row shows a green
  Done mark instead of the button, and the database refuses another Done it
  on the same John from the same person (`just_done`). Housemates can still
  say it needs doing.
- **Taking back a Done it leaves nothing to do.** Undoing its tick, from the
  toast, the John's sheet or History, takes the flag with it, its points
  and Wall post included. A flag a housemate raised stays open when its tick
  is taken back.
- **Remove flag**, on an open flag's sheet, for whoever raised it and for
  admins. Whoever is on call can't take down a flag someone else raised
  (the sheet says who can). A flag opened again after a miss can only be
  taken down by an admin. Added 30 October 2026.
- A flag never swaps and never hands over. It is **missed** at twice its
  window, or at the week's end if it's already overdue then. A missed flag is
  its holder's miss, and it closes there: it never opens again by itself.
  If it still needs doing, a housemate taps Needs doing again. (Until 29
  November 2026 a missed flag opened again every time, so an unticked bin
  came back daily, each one another miss.)
- If whoever is on call is away today, the flag goes to the fairest sharer
  who is home.
- **Week** shows who is on call for what in each housemate's group.
- **The Track record** gives each on-call John one row a week (Glyn, 8
  December 2026, option A), in place of a row for each flag: whoever was on
  call and how its times went ("You’re on call, 2 done", "Sam was on call,
  1 missed"), with the hazard edge once one was missed. The row opens its
  sheet, which lists each time it was needed (each opening its own John
  sheet, where Undo and Dispute are) and, for whoever was on call or an
  admin, **Did it more times?**: How many (1 to 14) and **Add**.
- **Adding times** (`add_on_call_times`) is for the times it was done and
  nobody marked. Each is a flag, raised by whoever was on call and done the
  moment it was raised: now, or the last second of an earlier week. Each
  adds its points to every sharer's share as any flag does, counts as done
  on time, and posts flagged and done on the Wall. Its own Undo works as a
  Done it's does (the flag goes with its tick), within its window. How
  often it was really flagged, which the deal weighs it by, counts them.

## Inputs and outputs

- `POST /v1/johns/{johnId}/on-call-times` (`add_on_call_times`) with
  `{weekId, count}` answers the new times' ids. Whoever was on call that
  week adds their own (`flags:write_own`), an admin anyone's
  (`history:write`); refusals `not_dealt` (no such started week, or whoever
  was on call has left), `not_yours`, `not_on_call` and `bad_count`. The
  Track record's read (`house_record`) says who was on call each week
  (`on_call`) and when each flag was raised (`flagged_at`).
- `raise_flag on /v1` with `RaiseFlag {johnId}` answers `FlagResponse {ok,
  assignmentId}`. A bad body is 400 "Say which John needs doing."; refusals
  are 409 in words.
- SQL: `raise_flag(p_john)` for housemates; `remove_flag(p_assignment)`; `open_flag`, `closes_at` and
  `deal_week(…, p_on_call)` for the engine. New columns `johns.kind`,
  `respond_hours`, `per_week`; `assignments.flagged_at`, `flagged_by`; table
  `on_call`; event kind `flagged`.
- Refusals: `not_on_call` (the John is due on a day), `not_dealt` (the week
  hasn't been handed out), `nobody_home` (everyone who shares it is away),
  `not_swappable` (a flag offered in a swap), `just_done` (a second Done it
  within 10 minutes), `not_your_flag` and `flag_settled` (removing a flag).
  A week with a flag in it can't be re-dealt.

## Edge cases

- A flag raised late on a Sunday stays with its holder into the next week:
  Today reads open flags from earlier weeks, and the old week closes once the
  flag settles (at most twice its window late). Every flag gets its full
  time, twice its window from when it was raised, whatever hour of the week
  that is (`closesAt` in core, `closes_at` in the database). Before, one
  that was overdue when its week ended was missed there and then, so a flag
  raised on the last morning had hours less than any other.
- Immunity spent on a flag doesn't leave the bin full: the flag passes to
  whoever else shares it, is home today and has least that week (as a flag
  finds its holder), theirs from then with the John's full time, and the Wall
  says "Skip used, so it went to Ben". With nobody else home it is skipped as
  a John due on a day is. A flag passed on this way can't be handed back by
  Undo.
- On call is weighed for the budget by its flags over its last four weeks
  on call, leaving out any that were let off (an admin's reset, an immunity
  with nobody to pass to): a run of let-offs doesn't make it count heavier.
- An archived on-call John drops off Today and isn't dealt.
- A house with no on-call Johns shows no On call section.
- When everyone who shares an on-call John is away for the week, nobody is on
  call for it and Today leaves it out.
- Turning a John from on a day to on call takes effect at the next deal.

## Platforms

Same on iOS, Android and web. The push for a flag uses the existing push
path.

## Done when

- [ ] An admin can make a John on call and set its window and how often.
- [ ] The deal puts someone on call, shown on Today and Week.
- [ ] Anyone can flag it; whoever is on call gets it on Today with a push.
- [ ] Whoever is on call can say Done it without a flag.
- [ ] A flag left too long is missed on its holder and doesn't open again.
