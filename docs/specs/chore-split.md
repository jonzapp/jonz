# Fair chore split

## What it does

A free page at jonz.app/tools/chore-split, open to anyone with no sign-in:
you list who lives with you and your chores, and it shows who does what
each week for a month, dealt the way a house's Johns are, so it comes out
about even. "Start this house" takes the chores into a new house as its
John list. It is how people who search for a fair way to split chores find
Jonz (marketing plan B, "Be the answer", 10 December 2026).

## Inputs and outputs

- People: 2 to 8 names (`SPLIT_PEOPLE_MIN`, `SPLIT_PEOPLE_MAX`); a blank
  name shows as "Person n".
- Chores: up to `DRAFT_MAX_JOHNS`, each a name, an effort of 1 to 20 points
  and how often (every 1 to 4 weeks). The page opens with an example house
  (Alex, Sam and Jo, and a flat share's set-day Johns).
- The split (`splitChores` in `packages/core/src/chore-split.ts`): the
  house's deal (`steadyRun`, Smart with no points limit) run for
  `SPLIT_WEEKS` (4) weeks, chores that come round every n weeks starting in
  different weeks. Each person's weeks and total points.
- Nothing is sent anywhere while splitting: it all runs on the device.
- "Start this house" keeps the chores on the device for 7 days
  (`apps/client/src/split-carry.ts`) and goes to sign-in, then to starting
  a house. Starting the house adds them as Johns (`keepSplit`, through
  `add_johns`), due on the quietest day at 21:00 with No kind; "Leave them
  out" starts an empty house instead. Moving a house's list (`?from=`) wins
  over a carried split.
- For search engines and AI assistants, `splitMarkdown(words)` gives the
  page's words with the example split as Markdown, for the pre-rendered
  copy of public pages.

## Edge cases

- Fewer than two people, or no chores: an empty state saying what to add.
- A chore needs a name before it can be added.
- Already in a house: the button goes to your Johns instead.
- Adding the Johns fails: the house is still made, and you go in.

## Platforms

The same on iOS, Android and web; device storage is `authStorage`.

## Done when

- [x] Signed out, the example house splits within one chore's points of
      even, and a new house started from it has its chores as Johns
      (`e2e/client-chore-split.spec.ts`).
