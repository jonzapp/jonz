# The site

jonz.app's front door (and, from part 2, its articles) is a site of its own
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
  its words (`articleSign`) on the pavement, never on ink (the brand guide).
- **Colours from Bin Night.** Every colour is a variable `apps/site/lib/look.ts`
  takes from `packages/core/src/bin-night.ts`.
- **Say it once, as the app does.** A card leaves out a line its title
  already says; "Running a house is free." is the last word, not repeated
  under the buttons.
