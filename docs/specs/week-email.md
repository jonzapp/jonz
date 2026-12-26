# Your Johns this week, by email

## What it does

Reminders are off on most phones that didn't set the house up, and without
them nothing tells a housemate that their week has been dealt. So each week,
once it's dealt, everyone whose reminders are off on every device gets one
email: their Johns, when each is due, and what they're on call for. Free for
every house. (Improvement 2 of the review by the app's goals; Glyn picked
"All five, in order", 26 Dec 2026.)

The other half of that improvement is reminders on an iPhone: see
"Reminders in an iPhone's browser" below.

## Inputs and outputs

- When: the clock's first turn (`/api/cron/tick`, every ten minutes) after
  the week is dealt, from 08:00 up to 21:00 where the house is, so a week
  dealt at midnight is told in the morning. A house's first week goes as
  soon as an admin deals it. Once a week: `week_emails` keeps a row for each
  house and week, written just before sending, so a second clock sends
  nothing, and a week dealt again isn't sent again.
- Which houses: `weeks_to_email(now)` (server only): a week that's running,
  not skipped and not sent.
- Who: `week_email_readers(house)` (server only): everyone living there who
  signs in, has an address, has no device in `push_subscriptions` and hasn't
  turned it off, a family's parents and kids alike. Someone with nothing
  this week (away, say) gets none.
- What: `@app/core` `week-email.ts`, `weekEmail(facts, reader)`, in look B
  (docs/specs/email.md): "Hi Ben, you have 3 Johns this week at Flat 3.", a
  row for each John still to do with its day and time, a row for each John
  they're on call for, and Open Jonz, which opens Today. In the reader's
  language, with times in the zone their notifications use, or the house's.
- Stopping it: "Stop this email" in the foot opens Settings
  (`/you?stop=week-email`), which turns it off as it opens and says so. The
  Weekly email row there is its switch: `notification_prefs.wants_week_email`,
  on until you turn it off, saved through `save_notifications`.

## Reminders in an iPhone's browser

An iPhone or iPad takes web notifications only once the site is on its home
screen (iOS 16.4 and later), so its browser can't turn them on.
`reminderSupport()` (`apps/client/src/api/push.web.ts`) says `homeScreen`
there, and each place that offers reminders shows the way instead of
nothing:

- Today's one-time offer says so and has Show me how, which opens three
  steps in a sheet: Tap Share, Tap Add to Home Screen, Open Jonz from there.
  Seeing the steps isn't an answer, so the offer stays; Not now is one.
- A new house's setup card opens the same sheet from its reminders step.
- Settings' Reminders shows the steps themselves.

The home screen's Jonz keeps its own sign-in, apart from the browser's, so
the last step says to sign in once more. There reminders work as anywhere:
Today offers Turn on.

## Edge cases

- Weeks already running when this arrived count as sent, so nobody got one
  halfway through a week.
- A John done before the email goes isn't in it.
- Turning reminders on, on any device, stops the email without touching its
  switch; turning them off again brings it back.
- An iPad says it's a Mac: one with a touchscreen is an iPad.
- Before iOS 16.4 even the home screen can't, so it says this browser can't
  send reminders, as elsewhere.
- Resend refusing one address is logged and holds nobody else up. The week
  isn't tried again.

- No `RESEND_API_KEY` (local, CI): the email is logged as skipped, and the
  week still counts as sent.

## Platforms

The email is the same everywhere, and so is its row on Settings, under
Reminders. The home screen's steps show only in an iPhone's or iPad's
browser. The phone apps take no reminders yet
(docs/specs/native-migration.md), so the email is what they have.

## Done when

- [x] The email, drawn in en and fr, with unit tests; `npm run email:preview` draws it.
- [x] Sent once a week per house by the clock, in the daytime, to whoever has reminders off, with database tests.
- [x] Stopped from its own link and from Settings, with an end-to-end test.
- [x] Today, the setup card and Settings show the way in an iPhone's browser, with unit tests.
- [ ] Glyn has seen a real one arrive.
