# The site

jonz.app's front door and its articles are a site of their own
(`apps/site`, `docs/specs/site.md`). It looks like Jonz but is plainly not
the app, so people know where they are (Glyn, 12 Dec 2026: "visually
distinct from the app", "look at Prefect and how their site differs").

- **Brand pieces yes, app chrome no.** Overpass, hi-vis amber, the J sign
  and hazard tape, as the app; never the app's bars, tabs, rows or sheets.
  ("Bin night", 12 Dec 2026.)
- **One look.** Bin night by day: an ink canvas at the top and foot, a light
  body between, hazard tape where they meet. It doesn't follow the phone's
  dark mode (Glyn: "the page will be one of these", 12 Dec 2026).
- **Big words.** Page titles in Overpass Black caps, 96 on a laptop and 52
  on a phone; one amber button for the thing to do, an outlined one beside
  it.
- **A sign on the pavement.** An article's picture is an amber sign with
  its short name on the pavement, never on ink (the brand guide); its link
  card is the same sign (`articleSign`), drawn by the API.
- **Road-sign pictures** (Glyn's pick, 13 Dec 2026: "be creative", "that go
  with our branding"). Each article's card carries a pictogram drawn like a
  road sign's figures: plain ink shapes with round ends on the amber plate,
  the J small in the corner (scales to split chores, a checklist, bins out,
  a suitcase for time away, someone on the sofa, a coin jar, a signed page,
  a table to compare, a calendar, and three standing people for the chore
  chart). Which picture an article gets is in the code
  (`articlePicture`); one without a picture keeps the J. At the top of the
  article's words the same sign stands on a post with a plate under it
  carrying the article's line, on the pavement, never in the ink top.
- **Diagrams worked out by the deal.** An article's diagrams are drawn by
  the site from the code's numbers (`article-diagrams.ts`), never typed in,
  each in a panel with its title and a line saying what to see: amber for
  how Jonz does it and grey for the other way, points as amber blocks,
  Johns in their kind's bin-lid colour, and a dashed line for the fair
  share. Each says the same in words for a screen reader. Steps are
  road-sign tiles; late and missed wear hazard tape, and nothing else does.
- **One chore chart, pick your size** (Glyn's pick, 13 Dec 2026: "a bunch
  of articles that are basically the same just with incrementing number of
  roommates"). The chore chart is one article for houses of 2 to 6, never
  one article a size: "How many of you?" on an ink panel with a pill for
  each size, the size shown in amber, then that size's month (how even it
  came out, the jobs, each week, how it evens out, taking turns instead).
  Each size has its own address in the article (#for-3-housemates), so a
  pill is a link and it works with no script; the five old addresses open
  it on their size. What changes with the size is said once, in the words.
- **A signpost for a choice.** Where an article helps someone choose
  (Jonz against other apps), the choice is a signpost on the pavement:
  amber fingers on an ink post pointing left and right, each with where it
  goes in caps and who it suits under it, Jonz's with the J.
- **The app in an article.** "Doing it in Jonz" shows a phone picture of the
  app on an ink panel with an amber glow, the one place an article shows
  the app.
- **The articles list** (Glyn: "it should support many articles so
  searching and filtering might be necessary and pagination", 12 Dec
  2026): the title, its line and a search box in the ink top, topics as
  pills with their counts, then what's shown and how many, the order
  (Newest first or A to Z; Best match when searching), 12 to a page in four
  columns (rows with a small sign on a phone), and numbered pages, each
  state its own address. A search marks what it found and shows the words
  around it; one that finds nothing offers Clear search and good places to
  start, which are chosen, never the most read.
- **An article**: back to Articles, its topic, its title (64 on a laptop,
  40 on a phone) and when it was written in the ink top; the lead larger;
  In this article beside the words on a laptop, kept in view and marking
  where you are, and under the lead on a phone; Start beside it; three more
  from the same topic first.
- **A notice** is a band above the ink top, the app's band in the site's
  look: a status ink with hazard tape along its top and the hazard icon,
  an offer or news on the pavement; its icon, its title in bold, its words
  and its link on one line where they fit, and a close button at the end.
- **Pricing** (Glyn's pick, 14 Dec 2026): the title, its lead and the
  Housemates / Family switch in the ink top; then Free and House Pass as the
  app's own tick grid (each group once, a Free and a Pass column, the Pass
  column in soft amber) beside the House Pass on a laptop (where it stays
  put as the page scrolls) and above it on a phone: the J tile and its
  name, its promise, the yearly price large with "a year" beside it, what
  it works out at, monthly under a line, the free month, Start, and the
  currency as pills that switch the prices in place, as the Housemates /
  Family switch does (no new page, no jump to the top). Then Split it with
  the house on the pavement band: the sizes picked as the chore chart's are
  (pills on ink, the picked one amber) and a road sign on a post with that
  many people and each one's part. Last, the questions people ask, with
  where the money goes and Ask for a free Pass beside them.
- **Report a problem** is a form on the light body under the ink top, the
  app's words: what it is as one segmented choice, the words, the email
  ("We reply here"), screenshots as small tiles with Add a screenshot, one
  amber button that says what it sends. Beside it on a laptop (under it on
  a phone) a card sending someone with a house to Help in the app. Sent
  says where the reply will come, with Send another.
- **Colours from Bin Night.** Every colour is a variable `apps/site/lib/look.ts`
  takes from `packages/core/src/bin-night.ts`.
- **Say it once, as the app does.** A card leaves out a line its title
  already says; "Running a house is free." is the last word, not repeated
  under the buttons.
