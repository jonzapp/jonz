# Help and tours

## What it does

A question mark in the title bar of every tab opens Help. It leads, as
help centres do, with the two ways to find something out: Ask Jonz (the
chat, for anyone who may use it) and Read the guide. Then Show me around:
the tours, the page you're on first ("This page"). Then the ways to report a
problem or send an idea (the same ones as the You page's Help section, #87). A
tour dims the page, lights one part of it at a time with an amber ring, and
says what it is in a card beside it. Someone new is offered Today's tour
once, on Today; Not now puts it away for good. Someone who joins a house
after its week was dealt (or before its first deal) has the tour as the
first step of Your first Johns instead.

## Inputs and outputs

- Tours are data in `@app/core` (`TOURS` in `tours.ts`): the page it
  starts on, who it's for, and up to five steps. A step names a spot
  (`TOUR_SPOTS`), and optionally another page and a condition (`admin`,
  `phone`, `laptop`, `toCheck`, `hasJohns`). The words are in `door.json`:
  `door.tour.<tour>.name` and `.title`, and each step's
  `door.tour.<tour>.<spot>.title` and `.body`.
- A screen tags a spot with `<TourSpot id="today.nextUp">`. It draws
  nothing; the tour player measures it and brings it into view.
- `TourProvider` (in the house layout) plays a tour: it opens the step's
  page, waits for the spot, skips a step whose spot never shows (2.5s), and
  places the card with `placeTourCard` (pure, tested in core).
- Which tours you've seen, and whether you've been offered Today's, are
  saved with your settings on your account (`toursSeen` and
  `tourOfferAnswered`, docs/specs/account-settings.md).
- The tours: Today, Week, House, Track record (its span, everyone's bars,
  and on a laptop the breakdown open beside them), and Setting up your
  house (for admins, across the John list, the rules, Week and Today).
  Help on Today, Week, Track record and House puts that page's tour first.

## Your first Johns

- In Next up's place on Today (`FirstJohnsCard`), only on your own Today,
  never a kid's a parent has switched to: before the house's first deal for
  everyone who doesn't deal, or in a week with nothing in it for someone who
  has never had a John here (`firstJohns` in core's `first-johns.ts`, from
  the Track record's rows, which reach back to the first week). A week off
  for someone who has had Johns keeps the plain card. While the record is
  read the card waits in outline; if it can't be read, the plain card shows.
- It says the day the week turns over, or who deals, how many things are
  left ("Three quick things before then.", then "You're all set until
  then."), and each as a row: Look round Jonz plays Today's tour (ticked
  once it's seen), Say what suits you opens Preferences (ticked once a day,
  a time or a John is picked), Turn on reminders is the setup card's step
  (`setup-steps.tsx`), left out where the browser can't have them.
- The tour's offer and the reminders' offer don't show beside it. With the
  first deal it's gone; an offer never answered can show then.

## The guide

- Read the guide opens `/house/guide`: How Jonz works, grouped (Getting
  started, How it works, Money, and Your family in a family), each topic a
  page at `/house/guide/<topic>`.
- The guide's pages are rows of the `pages` table (kind `guide`, migration
  `20270303090000_guide_in_pages.sql`), one per page per language (English
  and French): its title, its line, its section, its place in it, who sees
  it (everyone, housemates or a family), and its words in MDX. A reader
  gets their language's, English where a page isn't written in it yet
  (`guideFromRows`). The app and the site read the published ones from
  `GET /api/guide`; Ask Jonz, `read_page` over MCP, the owner's Ask Jonz and
  the support agent read the same rows, so reading and asking agree.
- The house's numbers are blocks in the words, filled in by core's
  `pageForHouse` (`page-blocks.ts`): `<Fact name="stake" />` (the house's
  Stake, hours, fees and prices), `<When house="staked|unstaked|family|housemates">`
  and `<When away="full|half|none">` around what only some houses read,
  `<Words id="…" />` for a line the app says elsewhere, and
  `<Tour name="today" />` for a tour's steps (from the code, so the guide
  and the tour say the same; a step's words read the same without the spot
  lit, no "from here"). Family words (parents, kids) come from the house.
- Getting started has a page for each of the four tabs, Settings last.
- Every guide page ends with Ask Jonz about this (when you may ask), and
  Jonz can point to the Guide with a page chip.
- The 18 pages' ids (`HOW_TOPICS`) are fixed: the tours, Help, `read_page`
  and the app's addresses name them. An address uses the id with dashes
  (`fair_shares` is `/guide/fair-shares`, `guideSlug`). Adding a page: add
  its id to `HOW_TOPICS` and its rows to a migration; the tests check every
  page is published in English and French (`apps/api/tests/db/guide.test.ts`).
- The open guide on the site (`/guide`) is the same pages with a new
  house's numbers (`OPEN_GUIDE_FACTS`), `docs/specs/site.md`.

## Adding a tour

1. Add its spots to `TOUR_SPOTS`, its entry to `TOURS` in core, and its
   words to `door.json`. The core
   tests check the limits (five steps, short words, sentence case, no
   "rota").
2. Wrap each spot on its screen in `<TourSpot id=…>`.
3. Add it to `client-tours.spec.ts`'s walk-through, which fails if a spot
   goes missing from its page.

## Edge cases

- A spot that isn't drawn (nothing to check, no Johns yet) is left out by
  its step's condition, so the count is what you see. One that still
  doesn't show after 2.5s is passed over rather than dimming nothing.
- Taps on the dimmed page do nothing: a tour shows, it never asks you to use
  the app. Skip on every step but the last; Escape or a phone's back skips.
- Turning the phone or resizing the window measures the spot again.
- Signed out, or outside a house: no question mark and no tours.

## Platforms

- Web: arrow keys step through, Escape skips, the browser scrolls the spot
  into view.
- iOS and Android: the spot's page scrolls to it (the Screen's own scroll or
  one of its columns); the card is announced to screen readers as it
  changes.

## Done when

- [ ] Every tab has the question mark; Help leads with Ask Jonz and Read
      the guide, then Show me around (this page first, "Seen" marks), and
      the report rows.
- [ ] The guide lists every topic for the kind of house, and each page
      shows the house's own numbers.
- [ ] Every tour plays to Done on a phone and a laptop with each spot lit
      and the card clear of it (`client-tours.spec.ts`).
- [ ] Someone new sees the offer once; Show me, Not now and Skip all put it
      away for good, after a reload too.
- [ ] Someone who joins after the deal sees when their first Johns come and
      their steps, each ticking as it's done (`client-first-days.spec.ts`).
