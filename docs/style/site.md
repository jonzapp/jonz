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
