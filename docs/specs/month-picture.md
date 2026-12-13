# The month as a picture

## What it does

Plan B's end-of-month card ("Be the answer", step 6): a picture of how the
house's month went that people want to post in their group chat. It is Who
did what as the monthly report email draws it (docs/specs/month-report.md):
the house's tally, then each person's first name, how their month went,
their streak and a bar a week in the Track record's colours, then the key.
No money, ever. Free for every house; the House Pass keeps the full report.

Glyn's picks on 13 Dec 2026: the picture "Who did what" (over the house's
sign alone, or best bits), and where, "Today in the first week too" (over
the Track record alone). Options:
https://claude.ai/artifact/725GrohsxxH9xCzjc6PsGk

## Inputs and outputs

- Where it's offered:
  - **Track record:** under the bars of a month that is over, "Share
    November" (outline, `ButtonRow atEdge`). Not for the month going on.
  - **Today:** for the whole of the next month's first week, a card in the
    panel, "How November went", "Flat 3's November in a picture, for your
    group chat. Money stays out of it." and Share November. Someone moving
    in? takes the place while it asks. With Monday weeks, November 2026's
    card shows from Monday 7 to Sunday 13 December: November's last week
    began on the 30th and ran to the 6th.
  - Both open one sheet: the picture, then Share picture (amber) and, on the
    web, Save picture; where the browser can't share a file (desktop
    Firefox, Chrome on Linux) Save picture alone, in amber.
- When a month is over: core `pictureReady({ weeks, now, zone }, month)`, the
  month is before the one the Track record calls this one (a week counts in
  the month it began in) and has a week in it. Today's month is core
  `pictureMonth({ weeks, now, zone })`: last month, while the week going on is
  the first that began in this month.
- The operation: `month_picture` (registry, `GET
  /v1/houses/{houseId}/month/{month}/picture`), scope house, `weeks:read`,
  run by the server, first party (not on MCP: an assistant would get the
  picture only as a long run of letters). Input `{ houseId, month }`;
  output `{ image, fileName, alt, width, height }`: the PNG as a data URL,
  `jonz-flat-3-2026-11.png`, the picture in words, and its size. Refused
  with `month_not_ready` before the month is over or for a month with
  nothing dealt, and as `not_in_house` to anyone else.
- How it's made: `apps/api/lib/moves/month-picture.ts` reads the month as
  the person in the operation's transaction (`lib/month-picture/facts.ts`:
  the house, its members and `house_record`, the same checks as the app),
  core `monthReport` works it out exactly as the email does, core
  `monthPicture(report, language)` puts it in the asker's language (first
  names, whole names where two share one, "Someone who left" for an account
  that's gone), and `lib/month-picture/draw.tsx` draws it with `next/og`
  (Satori), as the link cards are drawn: Day's pavement, the JONZ sign,
  Overpass. 1080 wide and at least 1350 tall (4:5, what a group chat shows
  whole), taller for a bigger house; its height is added up from the same
  sizes the drawing uses, a little generous, so nothing is ever cut off.

## Edge cases

- A family: the kids only, as the report (parents hold no Johns), with the
  family's words.
- Someone who moved out during the month keeps their line, by the name the
  Wall kept for them; an account deleted is "Someone who left".
- A week with nothing of theirs is a faint bar; time away isn't drawn
  (the report leaves it out too).
- The picture is drawn again each time the sheet opens (an admin can still
  change a past month); it stays in the app's cache while the sheet is
  open.
- Offline or a failed read: the sheet's `ReadFailed` with Try again.
- Closing the share sheet without sharing is not an error; a browser that
  turns the share down after all saves the picture instead.

## Platforms

- Web: the browser's share sheet with the picture as a file
  (`navigator.share({ files })`, where `navigator.canShare` says yes:
  phones, Safari, Chrome on Windows and ChromeOS), and Save picture, a
  download named by `fileName`.
- iOS: React Native's share sheet takes the data URL as the picture (Save
  Image is in it).
- Android: React Native's share sheet takes words only, so the Android app
  isn't offered the picture until it ships with a module that shares files
  (the store release is paused).

## Done when

- [x] Track record: Share November under a month that is over opens the
  sheet, and Share picture hands on the picture (web, iOS).
- [x] Today: the card shows in the next month's first week, not after,
  and not while Someone moving in? asks.
- [x] The picture says what the monthly report's Who did what says, with no
  money, in the asker's language.
- [x] Refused before the month is over and to anyone outside the house.
