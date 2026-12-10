# House rules maker

## What it does

A free page at jonz.app/tools/house-rules, open to anyone with no sign-in:
a group about to sign a lease picks how they'll share the chores, guests,
bills and quiet hours, and gets their house rules written out to copy into
the group chat. "Start this house" takes the chores into a new house as its
John list, as the chore split's does. It is how people who search for a
housemate or roommate agreement find Jonz (marketing plan B, "Be the
answer", build item 4, 10 December 2026).

## Inputs and outputs

- Who lives here and the chores: the chore split's own sections
  (`SplitPeople`, `SplitChores`), with its limits.
- Guests: how many nights a week a guest can stay (ask everyone first, up
  to 1, 2 or 3, any night), and when to tell everyone (no need, the same
  day, the day before), not asked when everyone must be asked first.
- Bills: rent and bills split equally or by room size; who pays them (one
  person paid back by everyone, everyone their own part, a shared account);
  how soon everyone pays their part (3 days, a week, by the month's end);
  house supplies (a kitty, taking turns, everyone their own).
- Quiet hours: Sunday to Thursday nights and Friday and Saturday nights,
  each one of `QUIET_TIMES` on the 24-hour clock, or none.
- Anything else: the house's own rules, one a line, up to
  `RULES_EXTRA_MAX` characters.
- The written rules (`rulesParts` in `packages/core/src/house-rules-maker.ts`):
  who agreed, then Chores (how they go round, and each with how often),
  Guests, Bills, Quiet hours and Anything else, a line each. Shown as
  Markdown (`rulesMarkdown`, everything typed escaped so it shows as typed
  and never becomes a link) and copied as plain words (`rulesText`).
- The page opens on the chore split's example house (Alex, Sam and Jo) with
  a choice made for everything (`sampleAgreement`), so its rules are written
  before anything is picked.
- Nothing is sent anywhere: it all runs on the device. Only "Start this
  house" keeps anything, the chores, on the device for 7 days
  (`apps/client/src/split-carry.ts`, which now notes which tool they came
  from, so starting the house says "from your house rules").
- For search engines and AI assistants, `houseRulesMarkdown(words)` gives
  the page's words with the example house's rules, for the pre-rendered
  copy of public pages (`publicPages`, the sitemap and every public page's
  foot links).

## Edge cases

- No chores: the rules leave Chores out.
- A blank name: "Person 3", as the chore split says it. Nobody listed: no
  "Agreed by" line.
- Copying fails (a browser that won't allow it): the button stays as it
  was, and the rules are on screen to select.
- Already in a house: the button goes to your Johns instead.
- The guests, bills, quiet hours and anything else don't go into the house:
  the app has no place for them yet.

## Platforms

The same on iOS, Android and web; the clipboard is `expo-clipboard`.

## Done when

- [x] Signed out, the example house's rules are written, follow a changed
      choice, and a new house started from them has their chores as Johns
      (`e2e/client-house-rules.spec.ts`).
