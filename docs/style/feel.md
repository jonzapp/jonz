# The feel: Bin Night

Jonz is council signage on every platform: pavement and tarmac grounds, ink,
one hi-vis amber, hazard for what's gone wrong, and a bin-lid colour per
kind of John. Calm by default, loud only for the moments that count.

## Colour

- **Hi-vis amber means your move, where you are and what you picked:** the
  fill of the one primary button on a screen, the pill behind the current
  tab's icon, and the fill of what's picked or on in a control: a
  `Segmented`'s chosen part, the days picked in `DayChips`, a `Calendar`'s
  picked ends, a `Switch` that's on and a `Slider`'s part up to its knob,
  its words in ink (`onHivis`). Never text, a border, a bar, a chip or an
  avatar, and never a button that's one of a pair you pick from (the vote's
  chosen one keeps its ink edge: a filled amber button means "do this").
  Ticks, rings and edges that mark a choice (`ChoiceRow`, `Select`,
  `ChoiceCards`, `ColourPicker`, a row's radio) stay ink. (Focus, #17; open
  tab's pill, 9 Dec; picked in amber, 9 Dec) *Backed by* Material's "one
  high-emphasis action per screen" and its selected states in the primary
  colour; amber text on pavement would also fail contrast.
- **Hazard** is only for late, overdue, missed, disputed, money lost or
  owed, and a limit nearly used (a `Progress` bar from 90%, its percentage
  beside it), and it always comes with an icon or a figure and a word. Destructive rows
  (Remove) use it as text; moves in a Danger zone wear it on their button. (Focus, #17) *Backed by* WCAG 1.4.1:
  colour is never the only way meaning is shown.
- **Green** only for the done tick, a good headline figure and a complete
  `Progress` bar. (Focus, #17; Progress, 15 Nov)
- **Colour stays neutral.** No colour per person, anywhere (the away
  calendar shades days, it doesn't colour people), and no colour that
  means nothing (no tinted icon tiles). (Who's away, #23; 9 Dec)
- **A John's kind wears its colour as a tag on its name** wherever a John's
  line names it: the kind's name in bold ink on a soft wash of its
  lid colour (20% by day, 30% after dark, `KIND_WASH`; the words reach 4.5
  to 1 on it whatever colour a house picks, which the theme test checks),
  leading the meta line (`KindMeta`, Row's `kind`), or after whose it is
  where a row says that first (the Track record's rows on a phone: "Sam,
  [Kitchen] was due 06:00"). That's a John's row (Today, Week, the Track
  record, Ask Jonz's week), a cover row, the turns ahead on Week, a
  family's board, On call (which now names the kind), Next up, the John
  sheet's head and search. A John with no kind has no tag. Where the line
  doesn't name the kind (the John list, under its kind's name; Ask Jonz's
  John cards and chips; the Kinds list) its colour is the `LidBar`. (Kind
  colours on Johns, and the lines that named a kind in words tagged too,
  9 Dec; was a `LidBar`, #23) *Backed by* the coloured labels of
  Linear, GitHub and Google Calendar; the name carries the meaning, so
  colour is never alone (WCAG 1.4.1).
- **Each house picks its kinds' colours:** one of eleven ready colours (the
  six old lids first) or any colour. After dark a ready colour wears its
  own night shade, picked by eye; any other is made lighter (after dark) or
  darker (by day) until it reaches 3 to 1 against the card, keeping its hue
  (`kindLid`). So a lid always reads, whatever colour a house picks.
  (Kinds list A and Colour picker, 14 Nov) *Backed by* WCAG 1.4.11.
- **Contrast:** words meet 4.5 to 1 against what's behind them and icons,
  edges and focus rings 3 to 1, in Day and Night. A theme test checks the
  token pairs (`packages/core/src/bin-night.test.ts`). (**New**) *Backed by*
  WCAG 1.4.3 and 1.4.11.
- Hazard and green as **words** sit on a card or a group, never on the bare
  pavement: in Day they reach 4.1 and 4.2 to 1 there, enough for an icon,
  not for small words.
- **Never write a colour by hand.** Colours come from `useTheme()`, which
  reads `BIN_NIGHT` in `@app/core`. (AGENTS.md)

## Signage

- Inside the house the sign shows in three places only: Today's next John on
  a `StreetPlate`, each John's square `TickBox`, and the tab icons stroked
  like the J. (In-app signs, #60)
- Hazard tape inside the house is only a 4pt left edge on an overdue or
  missed John. The full tape, the boxed wordmark and big caps stay on the
  front door, sign-in, the join page and the invite sheet. (Focus, #17; #60)
- **One sign per place.** Never put a logo above something that already
  says Jonz (the email's sign carries the J, so no logo above it). (Email
  look, 31 Oct)
- No eyebrows: no small label above a heading. (#60)
- Decoration is `aria-hidden`. (AGENTS.md)

## Surfaces

- The pavement page, and one inset group per section (card colour,
  radius 10, no border, hairlines that start at the text). (Focus, #17)
- **Corners step up by size:** a small mark 2, a button or a box 8
  (`RADIUS`), a group or the one card 10, a sheet 16. (Look A, 15 Nov; was 6
  for buttons and boxes)
- **Shadows only on what floats** over the page: a dropped menu, a search's
  suggestions, a tour's card, one soft shadow (`floatShadow`). Cards, groups
  and boxes stay flat. (Look A, 15 Nov)
- **A line between things is a `Separator`:** a hair thick in the border
  colour, across or down, or filling what's left of a row either side of a
  word ("or" on sign-in, a chat's summed-up line). A group's rows draw theirs
  from the words (`Hairline`, built on it). A panel's or a bar's edge stays
  its border. (Kit to shadcn's breadth, 15 Nov)
- At most one stand-alone card per screen (Today's Next up, House's month
  card). A card never holds a card or a tinted panel. (Focus, #17)

## Voice

- A good council notice written by a housemate: plain, short and fair, with
  a dry joke now and then. States the rule, never scolds. No emoji and no
  exclamation marks, anywhere. (Brand kit, 29 Oct; `docs/brand/README.md`)
  *Backed by* GOV.UK's plain English guidance and Nielsen's "match between
  the system and the real world".
- A light game, never a telling off: good weeks are cheered plainly ("5
  weeks on time in a row. Good going."), and a slip is met with a fresh
  start ("This week is a fresh start."), never blame. (Your weeks, 14 Nov)
  It hears you finish: once this week's Johns are all done, that line is
  "All done this week. That's your fresh start." (All five, in order, 26
  Dec)
- Plain international English: "take turns", never "rota"; no
  British-only words like "fortnight" or "hoover" in new copy. (29 Oct)
  One exception, on the site only: an article written for UK readers may
  say "cleaning rota", the words they search, in its title, its lines and
  its first paragraph (Glyn's pick, 13 Dec; docs/specs/articles.md).
- A chore is a **John**, many are **Johns**; the app is **Jonz**; the money
  is **the Stake**, the standings **the Table**, the feed **the Wall**,
  handing out a week **the deal**. (AGENTS.md, Words)
- Lucide icons only, reactions included. No emoji in the UI. (AGENTS.md)

## Day and Night

Both ship and follow the phone's setting unless you pick Day or Night under
Settings, and that pick follows you to every phone and computer you sign
in on (your settings, 11 Dec). Every screen is checked in both. (AGENTS.md)

## Drafts and options

Options and drafts shown to Glyn are pictures of the real app, or built
from its real components with sample data, never hand-drawn HTML. Hand
drawings drifted from the app twice. (Family version, 30 Oct; bug reports,
31 Oct) Give 2 to 4 true alternatives for one thing, lead with one
recommendation, and ask for one decision. (28 Oct)
They are shown in the standard design picker; how is in the `house-style`
skill, "Design options for Glyn". (3 Nov)
