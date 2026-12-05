---
name: house-style
description: Jonz's house style checklist. Load before changing any screen, component, sheet, email or draft mockup in this repo, and before showing Glyn design options.
---

# House style checklist

The rules are in `docs/style/` (start at `docs/style/README.md`). This is
the checklist that goes with them. Work through it for every UI change.

## Before you start

1. Read `principles.md` and `feel.md` always, then the guide's page for each
   topic you touch: `layout.md`, `lists.md`, `controls.md`, `states.md` or
   `words.md`.
2. Say whether the work is a **fix** (a screen made to follow a rule
   already in the guide, or a bug) or a **change** (anything else people
   would notice). A change needs Glyn's pick first (principle 5). Touch only
   the screens the work names.
3. Use the shared components in `apps/client/src/components/` (listed in
   `apps/client/AGENTS.md`). If one is missing, add it there, not inside a
   screen.
4. Take every value from the theme: `useTheme()` colours and text roles,
   `SPACE`, `TAP`, `RADIUS`, `GUTTER`, `INSET` and the other sizes in
   `apps/client/src/theme.ts`. No colour, font size or spacing typed by hand.

## While you build

- One amber button per screen at most. Hazard only for late, missed,
  disputed or money owed, always with an icon and a word.
- Buttons side by side: equal widths, stacking at full width when they don't
  fit. Never sized to their words, never cut off with "…".
- A button on its own fills its column on a phone (Deal week 1, Try again),
  and on a laptop fills a card, sheet or form; on the bare page of a wide
  laptop column it keeps its own width (`ButtonRow atEdge`). Every `Button` goes
  in a `ButtonRow`, alone or with others; lint (`jonz/button-in-row`) and
  `e2e/client-buttons.spec.ts` check it.
- Icon-only buttons: one size, one look, each with a spoken name.
- A side panel on a laptop is a pushed page or a sheet on a phone. One sheet
  at a time. Short choices are a `PickMenu`.
- Lists: one `Row`, urgent first, finished things folded, long lists load as
  you scroll with the shared foot, a designed empty state.
- Waiting (`states.md`, "Waiting"): a first read shows its own outline in
  `Waiting` (pieces in `outline.tsx`), never a bare spinner (lint
  `jonz/no-bare-spinner`); a button waiting on the server is `busy` with a
  `busyLabel`, never `disabled`; a list's new search uses `SearchLine` and
  `Dimmed`; a photo is a `Photo`; a failed read is `ReadFailed` with Try
  again, never the database's own message; an empty state only after the
  read.
- Words: the six text roles, caps only for the page title and short grid
  labels, commas not " · ", plain international English, no emoji, no
  exclamation marks. A chore is a John.

## Before you say it's done

1. Hold it to the five principles (`principles.md`): it shows and words
   things as the rest of the app does; nothing on the page says the same
   thing twice, and no new figure repeats one the app already shows; a
   newcomer would understand it; it's quick on a 320 phone; and it changed
   only what the work named. In the PR, name the rule or pick each change
   follows.
2. `npm run lint`, `npm run typecheck`, `npm test`.
3. Look at the change at 320 (small phone), 390 (phone), a laptop with the
   Ask Jonz panel open, and 1440, each in Day and Night. Check: nothing cut
   off or overlapping, buttons in a row equal, columns sharing a top edge,
   targets at least 48. The style page (`/style`, `/style?panel=1`) shows
   every building block at once; add any new block to it.
4. Put those pictures in the PR (its Pictures section). If the style page's
   pictures changed on purpose, make them again (docs/style/README.md, "What
   checks it") and say why in the PR.

## Design options for Glyn

- Show them with the `design-options-picker` skill. Its only copy is in the
  shared skills repo `glynfinck/skills` (`design-options-picker/`); if the
  skill isn't loaded, add that repo to the session and read it there.
- Theme: Overpass, uppercase titles at weight 900, colours from `BIN_NIGHT`
  in `packages/core/src/bin-night.ts` (light and dark): `bg` background,
  `surface` card, `sunk` muted, `fg` foreground, `muted` mutedForeground,
  `line` border, `rec` hivis, `onRec` onHivis. Day: `accent` and `bezel`
  foreground, `onAccent` card. Night: `accent` hivis, `onAccent` background,
  `bezel` border.
- Show the real app: every step is a screenshot of the web build (or a draft
  built from the real components with sample data). Never hand-drawn HTML.
  Live preview's `liveUrl` is the branch's Vercel preview or staging.
- Plain English; he often reads on an iPhone.

## When Glyn picks something

In the PR that builds it, change the rule in `docs/style/` and add a line to
`docs/style/decisions.md` (date, the pick in a sentence, the PR). If the pick
replaces a rule, rewrite that rule rather than adding a second one. Never
change a rule without a pick behind it.
