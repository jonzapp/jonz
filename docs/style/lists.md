# Lists and rows

## Rows

- **One `Row` everywhere:** a 32pt leading slot (tick box, avatar or icon),
  a one-line title, a meta line, one trailing item (a value, a status mark
  or a text button), 56 to 64pt tall with 48pt targets. A John is always a
  `JohnRow`. (Focus, #17)
- **A row's words are never cut off with "…":** its meta line wraps onto a
  second line, and so does a value in words, the row growing to hold them.
  If two lines still aren't enough, shorten the words or move some into the
  meta line. A John's name takes two lines wherever it sits beside a value
  or a choice (the John list, Whose turn next, your preferences, Money by
  month), and so does a long action (Let everyone off December); a choice
  of four that won't fit a small phone's row goes two to a row. Every page
  is checked at 320 and 390 for words cut short. (Cut-off words A, 10 Nov;
  review card 4, 4 Dec) A John's row on Today and Week wraps its name and
  meta line as far as they need (up to six lines each), never "…", and a
  Track record row's meta line takes three. (Screen review, easy to use,
  5 Dec)
- **One list, one height.** The rows of a list that lead to a page, open a
  sheet or offer a choice (History on House, Standings' rows under the
  weeks, Who lives here, the guide's topics, Settings) keep their title and
  their meta line to one line each on any phone 360 wide or more and on a
  laptop, so each row is 56 tall, or 64 with a meta line, and none grows
  taller than the rest: say it in fewer words rather than let one row
  wrap. A row that opens something is named as what it opens (Points and
  the stake). On a 320 phone the words still wrap rather than being cut
  short. Rows whose words are the house's own (a John, a Wall post, a
  name, an amount) wrap as they need, as above.
  `e2e/client-row-heights.spec.ts` checks House, Rules and the guide.
  (Glyn, rows one height, 11 Dec: "Row size inconsistent")
- **A chip never squeezes the words beside it.** Where a row's trailing chip
  (Due soon, Overdue) would leave its words narrower than 152 (a small
  phone, a thin column), the chip moves under the meta line, starting where
  the words start, and goes back beside them once there's room. Only a
  chip moves: a value, a control or a table's cells stay where they are.
  (Screen review, easy to use, 5 Dec)
- **A person's header on Week is their name and their counts, nothing
  else:** avatar, You or first name, and how many are done, overdue and to
  go on the right of the same line (under the name, for everyone alike,
  where they can't share it). Swap ready, on call and time away each have
  their own home (Today, Standings, the person's page, Time away), so the
  header shows none of them, and nor does the laptop's week summary.
  (Glyn, 22:38 5 Dec: "do we need swap ready and on call away at all
  here?")
- **A row says what sets its thing apart, not what is usual.** On the John
  list a row is when it's due, then only what is unusual (every 2 weeks, a
  photo, its group, on call); the rest is in the John's own sheet. One the
  house's effort brings round less often than it's set to says how often it
  really comes, in its schedule's place ("Thu 21:00, about every 2 weeks"),
  and its sheet says why. (All five, in order, 26 Dec) Each kind
  is a section with its count on the right, and the page's sum and Add a
  John sit over the list on a phone as on a laptop. (John list A, 10 Nov)
- **A house's kinds are its own,** named in its language, and an admin
  keeps them on the Kinds list under the John list: one row a kind (its lid
  bar, its name, how many Johns), then Add a kind. A kind opens in the
  panel beside the list on a laptop or a sheet on a phone: its name, its
  colour, how a John of it looks, Move up and Move down (which happen at
  once), then Save and Delete. A kind sorts the list and colours its Johns;
  it changes nothing in the deal (that's a group). (Kinds list A, 14 Nov)
- **A John in none of the house's kinds sits in No kind,** the one
  catch-all: last on the John list, its group a dashed outline with no
  card colour, and a line under it saying what it is ("Johns in none of
  the kinds above.", and for an admin "Open one to give it a kind."). Its
  rows line up with every other section's, and their lids are grey. No
  kind is always the last choice in a John's Kind, so an admin can put a
  John there on purpose; it isn't a kind, so it has no row on the Kinds
  list and can't be renamed or deleted. Any kind can be deleted, its
  Johns moving to No kind, and the kind's sheet says so above Delete when
  it has Johns. The section goes once it's empty. (One No kind, Dashed,
  14 Nov) *Not* a second catch-all kind such as Everything else, or a
  pick of where Johns go each time a kind is deleted.
- **A new house starts with no kinds.** Its setup chat names a few that fit
  as it adds the Johns and sorts each one into a kind. (14 Nov)
- **On a laptop a John on the John list is one line of lined-up columns**
  (`JohnLine`): its lid bar and name, when it's due, how often, what else
  sets it apart (photo, its group, how many do it), and its points, so a
  kind reads down like a timetable. The kinds go one under another in their
  set order, never packed into columns. With a John open in the panel
  beside it, how often (when it isn't every week) and the rest go on a line
  under the name. (John list C, 13 Nov) *Not* the kinds packed into
  whichever column is shortest: the order then jumps about and changes with
  the window.
- **No row is filled to stand out,** so no fill ever runs past the
  hairlines, which start at the words. Your own row says You beside your ink
  plate, and everyone else is their first name, in every list of people
  (Standings, Week, Track record, Ask Jonz usage); a person's own
  page uses their whole name, and an avatar's initials always come from
  the whole name (KP, never KI). (Screen review, names, 5 Dec) one picked from several has a tick at its end (`RowTick`), as a
  Select's list does; the one open beside its list on a laptop has a 3pt
  ink edge. The grey under the mouse or a finger, or the one the arrow keys
  will open, stays: it is there only while you point. A Wall flag still open
  keeps its faint amber. (Highlighted rows B, 5 Dec) *Not* the grey fill
  that ran to the card's edges past the lines, *not* lines edge to edge
  (shadcn's Table), and *not* a rounded fill set in from the edges (shadcn's
  sidebar).
- **Every table is one `Table`** (shadcn's Table): its column names in
  section-label caps on the table's own card colour at its top, a line
  under them, then a row to a line where it fits, a line between rows
  starting at the words, numbers at their right, and a row that opens
  tinted under the mouse. The owner's busy lists, Week on a laptop, the
  John list and a table in an Ask Jonz reply all use it; a reply's names
  are heard by a screen reader, as its cells are one by one. (One Table A,
  15 Nov; was a grey band on the owner's lists, names floating over Week's
  rows, and bold names on a band in replies)
- **An admin's fixes are rows, not a row of buttons:** in a John's sheet,
  "Admin" holds Fix the result, which opens the results to choose from in
  its place, and on a John someone did that isn't the admin's own, Change
  who did it under it, which opens "Who did it?" for the whole house in
  its place. (Admin fixes A, 10 Nov; changing who did it A, 7 Dec)
- A Wall item is a `Row` with a sentence that names its John and an icon
  that says what happened (a flag for a flag), never just "flagged". (Wall
  items A, #55)
- **A Wall row holds nothing to press but itself,** lined up on its first
  line of words (`Row top`): the face at the top, the sentence, the time
  level with it at the trailing edge, then the meta line with what the
  house gave it as counts after the words, so a row that took reactions is
  no taller than one that didn't. Reactions and Undo are given in the sheet
  the row opens, its John's or its post's. (Wall row C, 13 Nov) A post
  about a John opens that John's sheet, whatever its week, while the house
  still has it; a month's "closed" post opens that month on the Track
  record, with its money's sheet open. (Track record as one view, 7 Dec)

## Groups and spacing

- One inset `Group` per section; a 16pt gutter plus 16pt inset; 8 from a
  section label to its group; 32 between sections. All from `SPACE`, `GUTTER`,
  `INSET`, `LABEL_GAP` and `SECTION_GAP`, never a typed number. (Focus, #17)

## Order

- **Urgent first,** not the order the data arrives in: what needs you, then
  what's next, then the rest. (UI review, 25 Oct) *Backed by* NN/g on
  progressive disclosure, and Nielsen's "aesthetic and minimalist design".
- **The John list keeps the order Johns were made in,** oldest first, and
  Johns made together (Ask Jonz adding a list at once) by name, so the
  order never changes between reads. (Screen review, easy to use, 5 Dec)
- Finished things fold away (`DoneFold`: "Done (3)", with how many were
  late). (Focus, #17)
- **A chat's asides fold quietly** in one `QuietFold`: Meta words with a
  chevron that turns down when open ("Thought for 4 seconds" over Jonz's
  steps; "Jonz summed up 38 earlier messages", with a line either side).
  (Kit to shadcn's breadth, 15 Nov)
- **Quiet news folds, news that matters leads.** On the Wall a day's ticks
  made on time (two or more) fold into one row at the day's foot, "3 ticked
  on time" with who under it, so misses, late ticks, disputes, perks and
  notices are read first. (The Wall A, 10 Nov)
- One home per thing: a John, a person, a setting each have one page or
  sheet; other places link to it rather than repeat it. (Focus, #17; fair
  shares, 28 Oct) A John shows once on a page: a bin flagged for whoever
  is on call shows under On call, not again under what's still to do. A
  list of people shows you once: Ask Jonz usage has your share as its
  figure and lists only the others under "Who used it", and a closed
  month's money is one row each, what they lost and got as one amount, up
  in green or down in red (Glyn, one row each, 7 Dec). An empty part of a
  page says so once: a closed month nobody lost money in says so once in
  its sheet. (Screen review, say each thing once, 5 Dec) Pay day is one row per kid, whatever they're owed for
  ("Pay Leo £6.20 for August and September"), oldest owed first, and its
  one Paid pays every month in it. (Screen review, easy to use, 5 Dec)

## Long lists

- **Load as you scroll,** the same way everywhere (the Wall, the
  audit log, any list that grows), with one shared foot: how far back,
  Loading more, That's everything, Try again. "Show more" stays for the
  keyboard and short pages. On a laptop the foot is pinned full width along
  the bottom. (Long lists A, 31 Oct, #82) *Backed by* NN/g: endless lists
  suit feeds but need a reachable foot and a keyboard way in.
- Never fetch a whole table into the app. (Admin lists, 31 Oct)

## Admin lists

Built for very many rows from the start. (Admin lists, 31 Oct)

- No day headings; a time column instead.
- Search and filters run on the server, with indexes, and only the visible
  rows are drawn.
- **One search everywhere:** a single smart box, filters as tags. The empty
  box lists the page's filters (Who, What, When or the page's own) and recent
  searches, so nothing is hidden. Filters stay in the link. A count and
  Download, a "14 new" pill, and "Show more like this" on an entry. (Busy
  lists B, 31 Oct) How it shows a search on its way is in
  [states](states.md#waiting). (Search loading A, 10 Nov)
- Lists of things page by 50; timelines load as you scroll and have a When
  filter. (Owner admin, 30 Oct)
- A list of things waiting on you (the Inbox) opens on everything, never
  hiding what's done: what needs you first as its own group, then everything
  else, each under its name and count ("Needs a reply, 3"). Search and
  filters narrow both groups at once and an empty group is left out; picking
  a state by hand shows one plain list. (Inbox two groups A, 13 Nov)

## Calendars and grids

- A month calendar shades days; tapping a day opens a sheet listing who.
  (Who's away F, #23)
- Today is an outlined whole day, never a filled circle or ring. (Who's
  away B, #23)
- Every month calendar that shows what happened or who's away is the kit's
  `MonthGrid`: the month between two arrows, the weekdays, each day's date
  over one line of its own (Who's away's count), its key as the card's
  last lines (`CalendarKey`), and every day a button opening its day
  sheet, which ends with Day before and Day after (`DayWalk`). (Money by
  month as a calendar, 5 Dec; Money by month went into the Track record,
  7 Dec)
- One calendar shape: every calendar is the month (weeks from the house's
  first day, the months either side lighter, the same day height). A page
  shows one calendar; picking days is in a sheet from a button under it,
  plain (no shading), its picked ends hi-vis amber (ink before 9 Dec) and the days between grey.
  (One calendar D, 13 Nov) Picking is the kit's `Calendar`, a run of days
  (time away) or one (moving out, a `DateField`'s), opening on the month
  of the day picked. (Kit to shadcn's breadth, 15 Nov)
- Records over time are bars that share the width, one per week (on Week,
  one per John), coloured by the worst thing in it: `WeekStrip`. The week
  going on is an outline on Today, Standings and Track record alike until
  something in it slips (late or missed), and a tick counts as done the
  moment it's made, before its questions close. (Screen review, this
  week's bar, 5 Dec) Each row's bars fill its width, however few: one is the
  whole row, four share it in quarters, and past 26 they wrap onto as few
  lines as fit, shared out evenly. A John an admin let off keeps its
  grey bar, drawn paler, and says "Doesn’t count" in the key and on the
  line under ("6 don’t count"), never "skipped", which is only a skip
  used, a week skipped or a John nobody was home to take; one person's
  breakdown names who took each one off ("Glyn took it off") and why
  each skipped one was ("used a skip"). A week counts in the month it
  began in, as a month's money counts it, so Month is the month the week
  going on began in and never opens empty (on 5 December, with this week
  begun on 30 November, it shows November). Track record is a Week or a
  Month at a time, never a year; the span going on now shows first, and
  the small `Select` beside the grid's heading reaches any earlier week or
  month back to the house's first week, and a past span's key drops "this
  week is outlined". (Fair shares, 28 Oct, #35; Glyn, older history, 5
  Dec; Glyn, bars that fill the row and "Doesn’t count", 5 Dec; Glyn,
  Year goes, 7 Dec)
- The monthly report email draws its month the same way: each person's
  line and streak over a bar a week that fills the row, in the same
  colours, then the Track record's key; the money is a Settle up card.
  (Glyn, Track record bars, 10 Dec)
- **The month as a picture for the group chat** is that same Who did
  what, with no money: drawn by the API on Day's pavement, JONZ's sign at
  the top, "HOW NOVEMBER WENT", the house's tally, then each person's line
  (first names) over a bar a week and the key; 1080 wide, 4:5, taller for a
  bigger house. It is offered in two places only: under a month that is
  over on the Track record ("Share November", outline, the first thing
  under the bars), and on Today for the whole of the next month's first
  week, as a card in Someone moving in?'s place (that one wins while it
  asks). Both open one sheet: the picture, then Share picture (amber) and,
  on the web, Save picture, or Save picture alone in amber where the
  browser can't share a file. Free for every house. (Glyn, month picture
  "Who did what" and "Today in the first week too", 13 Dec)
- **Track record is one view:** the Week or Month switch and its `Select`
  drive everything under them, in this order: everyone's bars, a closed
  month's money (one row opening the month's sheet), then that span's
  Johns, a section a week, newest first, each John a row opening its
  sheet, done ones folded, then one row a week for each on-call John
  (whoever was on call, their picture, and how its times went: "You’re on
  call, 2 done"; the hazard edge once one was missed), opening its sheet:
  each time it was needed, each opening its own sheet, then for whoever
  was on call or an admin "Did it more times?", How many and amber Add,
  each counting in that week, done on time; then the Johns on the list nobody was dealt that
  week in their own fold at its foot ("Not dealt that week (2)", a dashed
  circle and the points on each, each opening its sheet; only for a week
  you lived here, and not while someone is picked). Tapping a name picks them: their row is marked,
  where their points come from shows under the bars on a phone and beside
  them on a laptop (yours until you pick someone), and only their Johns
  show; tapping them again, or Everyone in the Johns' Select, shows
  everyone. Nobody has a record page of their own: a housemate's page and
  Today's Your weeks open the Track record with them picked. House's
  History leads to it ("Every week since July 2025").
  (Glyn, Track record as one view, 7 Dec; was a page for one person, and
  Money by month on its own page. The undealt fold: Glyn, 7 Dec, in place
  of an "Add a John you did" button, so the move stays on the John sheet.
  The on-call rows: Glyn, 8 Dec, over a count you change on the row)
- A week an admin changed (a reset, a let off) is drawn paler, in its own
  colour, and the key names a paler bar "Changed by an admin" when one
  shows, other than a let-off one, which its own word names. No dot or
  other mark on a bar. (Glyn, changed weeks, 5 Dec)
- Today's Your weeks card draws the same strip: always 8 bars across, the
  weeks still to come in grey, laid out as your Track record row (a kind
  line and your on-time figure, the bars, what your streak earns next).
  (Your weeks A, 14 Nov) Its line under starts with the weeks it counts
  ("Last 5 weeks, next skip in 1 week"). (Screen review, one number, 5 Dec)
- **How someone is doing is one figure, their percent on time, and it
  always says its weeks** ("Last 8 weeks", "This week", "Every week since
  July 2025"). Standings is one row each, the Track record row: the name,
  the percent, a bar a week, then on the line under how their weeks went,
  their streak, skips and swap ready, and the month's money (a family's
  pocket money earned) at its end, best on time first. A housemate's page
  opens with the same row, their whole name, then a row to their Track
  record. Today has no place or money line; points and fair shares are
  said only on Week (its popover). Never a second figure beside the
  percent that could disagree with it (a place, a points total, "2 points
  ahead of the average"). (Screen review, one number A, 5 Dec; was the
  Table of points and money for this week, this month or since you
  joined, a second grid under History, and Today's place and money line)
- **Where everyone stands is one `BarChart`:** a line each, its face and
  name, a bar either side of a thin middle line (behind to the left, ahead
  to the right, as long as its share of the furthest), and its number in ink
  at the end, the halves named over it (Behind, Ahead). One series, in ink,
  so no key and no colour to learn; the numbers are its table, and a screen
  reader hears it as one picture naming each and their number. Week's fair
  shares (`SharesChart`, in its popover or sheet) and an Ask Jonz reply's
  fair shares card draw the same one, the card with Track record at its
  section's end. (Kit plan, Chart, 15 Nov; was a row each with the number
  at its end) *Backed by* shadcn's Chart (a bar chart with negative values).
- **How far through something is, is one `Progress` bar:** a thin bar on
  the grey track, its name and how much on one line over it. Ink while
  it's going, hazard once a limit is nearly used (Ask Jonz's week from 90%,
  its percentage beside it), green once it's complete; never amber. A new
  house's setup steps, the Pass's free month and Ask Jonz's week use it.
  The Week's coloured bar (done, disputed, overdue, to go) is a
  different job and stays its own, as do the `WeekStrip` bars. Its key
  lists only the parts the week has, as Track record's does (no "0
  disputed"), spread from the words' line to the bar's right end. (Kit plan,
  Progress, 15 Nov) *Backed by* WAI-ARIA's progressbar role and shadcn's
  Progress.

## Empty lists

Every list has a designed empty state: what will appear here, why it's
empty, and how to add the first one, with that action as its one button.
Never a blank group. (**New**) *Backed by* NN/g's guidance on empty states.
