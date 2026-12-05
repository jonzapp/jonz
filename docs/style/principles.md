# The principles

Five standards every screen, word and change in Jonz is held to. They come
before the rest of this guide: the other pages say how, these say why.
When a rule elsewhere seems to clash with one of them, ask Glyn rather
than pick for him. (Glyn, 5 Dec: "consistency and ease of use and also
making things simple to understand"; "not displaying the same thing
multiple times"; no "sweeping blanket mass changes without them being
intentional".)

## 1. Consistent

**The same thing looks, reads and works the same everywhere.** One word for
each thing ([words](words.md#one-word-for-each-thing)), one component for
each job (`apps/client/AGENTS.md`), one way to show each kind of fact. A
person, a week, a John, a money figure or a status is drawn the same on
Today, Week, House, a sheet and the owner's pages.

- When two screens disagree, one of them is wrong. Fix it toward the rule
  in this guide. If the guide has no rule, ask; never make a third way.
- Your own row says You, everywhere; people are named the same way in
  every list.
- A key says only what the thing above it shows, in the same words on
  every page.

*Backed by* Nielsen's heuristic 4, Consistency and standards ("Users
should not have to wonder whether different words, situations, or actions
mean the same thing"); Shneiderman's first golden rule, Strive for
consistency; Apple's HIG, Familiarity ("Keep visuals and interactions
consistent"); GOV.UK's Be consistent, not uniform; ISO 9241-110's
conformity with user expectations.

## 2. Say each thing once

**Each fact has one home and is said one way.** A screen never shows the
same thing twice, and a question the app answers gets one figure, shown the
same way wherever it shows. Other places link to the home rather than
repeat it. This grows the older rule, one home per thing
([lists](lists.md#order); Focus, #17).

- One John shows once on a page, in the section that matters most for it.
- One question, one number. "How am I doing?" is one figure, not a points
  total, a place, a percentage and a streak side by side that can
  disagree. Perks (skips, swaps) and money are things you have, not
  scores, and are said as such.
- An empty part of a page says it's empty once, where you'd look.
- Before adding a figure, look for where the app already says it. Point
  there, or move it, rather than add a second copy.

*Backed by* Nielsen's "Do each thing once" (Reduce redundancy, 2002:
duplicates add complexity, and people rarely notice they are duplicates);
heuristic 8, Aesthetic and minimalist design; Apple's HIG, Simplicity
("Include just what's necessary"); Laws of UX on cognitive load (what
doesn't help understanding uses up the attention that does). Copies also
drift apart, and then they disagree.

## 3. Simple to understand

**A newcomer understands a screen without being taught.** Plain words
([feel](feel.md#voice)); every number ends with what it means; the game's
own names come with a plain line where they show
([words](words.md#our-own-words-said-where-they-show)); one idea per line.

- Say the thing, not the system's word for it.
- A figure that needs a paragraph to explain is the wrong figure.
- Fewer, clearer things beat more, cleverer ones.

*Backed by* Nielsen's heuristic 2, Match between the system and the real
world ("The design should speak the users' language"); GOV.UK's Do the
hard work to make it simple; ISO 9241-110's self-descriptiveness; Apple's
HIG, Be concise.

## 4. Easy to use

**The next thing to do is obvious and quick, on a small phone, one-handed.**
One amber button per screen ([feel](feel.md#colour)); nothing cut off at
320 ([words](words.md)); targets at least 48 ([controls](controls.md#sizes));
what needs you first ([lists](lists.md#order)); every mistake undone from
where it was made ([states](states.md#mistakes)); the app offers what helps
(reminders, a tour) once, without nagging.

*Backed by* Apple's HIG, Agency ("Help people recover from mistakes");
Shneiderman's rules 6 and 8 (easy reversal, less to remember); ISO
9241-110's suitability for the user's tasks and use error robustness.

## 5. Change on purpose

**Glyn likes how Jonz is now. Change only what a finding or a pick calls
for, and only on the screens it names.**

- A **fix** makes a screen follow a rule already in this guide, or mends a
  bug. It names the rule or pick it follows. Fixes go ahead.
- A **change** alters how the app works or looks beyond that (a new
  figure, a new card, moving or removing something people use). It is
  Glyn's pick: 2 to 4 options with pictures of the real app and one
  recommendation ([feel](feel.md#drafts-and-options)), then a line in
  [decisions.md](decisions.md).
- No sweeping restyles, no "while I'm here" edits, no rule rewritten
  because a screen broke it: fix the screen. A pick that replaces a rule
  rewrites it ([README](README.md#changing-a-rule)).
- Each PR says what changed for people, screen by screen, with before and
  after pictures, so nothing changes by surprise.

*Backed by* Google's research on change aversion (Aaron Sedley: people
react against changes they didn't expect, so explain each one and make
sure it truly helps); Brad Frost's design system governance (changes are
reviewed, released and announced, never slipped in); Apple's HIG, Craft
("Be deliberate with each decision"); GOV.UK's Iterate, then iterate
again (start small).

## Reviewing the app

A review of the screens works through these, in this order:

1. Look at every screen as the people who use it: a housemate, an admin, a
   kid and a parent, the owner; phone (390 and 320) and laptop, Day and
   Night.
2. Write each finding against a principle above.
3. Check it against this guide and [decisions.md](decisions.md). Drop any
   that would undo a pick, and say which and why.
4. Check the findings against each other, so no two fixes pull opposite
   ways.
5. Sort them into fixes and changes (principle 5). Fixes are one list;
   each change is its own choice for Glyn.
6. Group them by principle, so the review reads as a few themes rather
   than a long list.
