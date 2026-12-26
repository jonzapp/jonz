# The monthly house report

## What it does

A House Pass extra (Glyn's pick on 10 Dec 2026, "Tuned House Pass"; he said
yes to a monthly report on 11 Nov). Early each month, everyone in a house
with the Pass gets one email about the month before: who did what, everyone's
streak, and the money (what the month came to, and who still owes whom). A
family's goes to the parents, with the pocket money each kid earned instead of
the money. It's the Track record's month, sent: a button opens that month in
Jonz.

## Inputs and outputs

- When: from 09:00 on the 1st, in the house's time zone, on the clock's next
  turn (`/api/cron/tick`, every ten minutes). Only last month's report is
  ever sent. A house's report waits until that month can't change any more:
  every John in a week that started in it settled (the Track record's month,
  so a last week that starts on the 30th runs on into the next month), every
  John due in it settled, and, if any of them cost money or the house split
  the House Pass's cost in it (Split the Pass), the month split
  (`month_closes`). So a month with a tick still being checked, or a last
  week still going, goes a few days later, never wrong.
- Who: everyone living in the house who signs in and hasn't turned it off
  (`month_report_readers`, server only), in their own language. In a family,
  the parents only. A month with nothing dealt in it sends nothing.
- What: `@app/core` `month-report.ts`. `reportMonth(now, zone)` is the
  month to send, `monthReport(facts)` works the month out from the same rows
  the Track record reads (`recordRows`, a week belonging to the month it
  starts in), and `monthReportEmail(report, reader)` draws it in look B
  (docs/specs/email.md): the tally as the bold line ("12 Johns done, 10 on
  time."), then Who did what as the Track record's Month draws it (Glyn's
  pick, 10 Dec 2026): each person (the reader as "You") with how their
  month went under their name, their streak on the right, and a bar a week
  in the Track record's colours, each week's bar as it ended (the month's
  last week too, though it ends in the next month); then the Track record's
  key, its sentence and a word for each colour shown. Then the money from
  the reader's side in a Settle up card ("What November came to: You +£4,
  Ben −£4.50." and each transfer Settle up would ask, "Ben owes you £4",
  what the reader owes in hazard), or Pocket money earned in a family's
  card, and See November in Jonz (`/week/record?span=month&at=yyyy-MM`).
  The bars, the key and the card are `renderEmail`'s `bars`, `key` and
  `card` blocks; the plain-text copy says the same in words. The foot says why they got it and
  links to Settings to turn it off.
- Once: `apps/api/lib/pass/report.ts` writes the house's `month_reports`
  row (unique on house and month, server only) before it sends, so a second
  clock sends nothing; each email also carries the idempotency key
  `month-report-<house>-<month>-<person>`. A failing house is logged and
  tried again next turn; a turn stops starting new houses after 15 seconds.
- Off: `notification_prefs.wants_month_report` (on unless you say no),
  saved by `save_notifications` (its optional `p_wants_month_report`) and
  read by `my_notifications`. Settings has a Monthly report row under
  Weekly email: a switch with the Pass, saved at once; without it, a lock and
  "Comes with the House Pass", opening the Pass page. A kid in a family has
  no row.

## Edge cases

- Who did what lists everyone living there now, as the Track record does.
  Someone who moved out shows only in the money, by name, or "Someone who
  left" once their account is deleted.
- Someone who joined mid-month shows from the week they joined.
- The Pass ending: no report from the next morning on; one already due but
  not yet settled waits and is then not sent.
- No `RESEND_API_KEY` (local, CI): the email is logged as skipped, and the
  month still counts as sent.
- A housemate house without a Stake has no money section, unless it splits
  the House Pass's cost: then the money is that split.

## Platforms

Email. The Settings row is the same on iOS, Android and web.

## Done when

- [x] The report, worked out and drawn in en and fr, with unit tests.
- [x] Sent once per house per month by the clock, waiting for a settled month, with database tests.
- [x] Turned off per person in Settings; a house without the Pass sees the row locked.
- [ ] Glyn has seen a real one arrive (his house, 1 Jan 2027).
