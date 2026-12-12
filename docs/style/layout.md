# Phone and laptop

## The sizes

| Name | Width | What changes |
| --- | --- | --- |
| Small phone | 320 to 359 | Below `NARROW` (360): pairs of buttons stack |
| Phone | 360 to 1023 | Tabs along the bottom, sheets from the bottom |
| Laptop | `WIDE` (1024) and up | The left rail (`RAIL`, 232, or folded `RAIL_SLIM`, 88), docked side panels, centred sheets, drop-down menus |
| Laptop with a panel open | A laptop minus `PANEL` (400) | Ask Jonz or a John open on the right: the page narrows, it doesn't reflow |

Every screen is checked at 320, 390, a laptop with a panel open, and 1440,
in Day and Night. (#40, #59; 320 is **New**) *Backed by* WCAG 1.4.10, which
asks for nothing lost at 320 wide.

*Differs:* Material designs for a middle size (600 to 840) for tablets and
folding phones. Jonz has none: up to 1024 is the phone layout. Decide before
the store release; until then a tablet gets the phone layout, which must
still look right stretched (content capped, nothing pinned to far edges).

## Navigation

- Four tabs, Today, Week, House and You: along the bottom on a phone, a left
  rail from `WIDE`. House is the house's (its life, its setup, its Pass);
  You is yours (your settings, help, moving out and leaving). Pages pushed
  from House or You keep the tabs. (Focus, #17; Fourth tab A, 12 Nov)
- **The open tab's icon sits in a hi-vis pill,** its name in ink beside or
  under it, the others' icons and names muted (`PlaceIcon`). One look on a
  phone's tabs, the rail open or folded, and the owner's tabs: the pill is
  56 by 32 round the icon, and 48 wide on the open rail, where it reaches
  out to Search's edge and the icon stays put. It wraps only the icon, so
  nothing comes near the words; a phone's tab and a folded place are 64
  tall (`TAB`) to give it room. An owner's page under its tab is bold when
  open. No line beside or over the tab. (Glyn: the line "doesn't get really
  close to the text" picked the amber pill on the icon over a line at the
  edge and a grey tile, 9 Dec; was a 3pt marker, #17) *Backed by* Material
  3's active indicator on its navigation bar and rail.
- **Ctrl K goes anywhere in the house** (⌘K on a Mac), on the web: the
  command box (`CommandBox`, shadcn's Command) over the page, as high as a
  third of the way down and as wide as a sheet. With nothing typed it lists
  the pages; typing finds the Johns, the housemates and the pages, in that
  order, each word typed starting a word of the name (as the time zone
  search finds). ↑ ↓ and Enter open one, as a click does; Esc, a click
  beside it or Ctrl K again put it away. A John of this week opens its
  sheet, yours first, as a chat's chip does, else the John list; a
  housemate opens their page. On a laptop the rail's Search, under the
  house's name, opens it too, its keys at its end (`Kbd`). A phone keeps
  its tabs and has no Search. (Kit plan, laptop extras, 15 Nov) *Backed by*
  shadcn's Command and WAI-ARIA's combobox with a listbox.
- **The side bar folds on a laptop.** The Fold button on its own line under
  the rail's header (the house's name, or the sign and the Owner chip on the
  owner's), as wide as Search under it, its icon over the places' icons and
  Ctrl B at its end as Search shows Ctrl K, or Ctrl B (⌘B on a Mac), folds it from `RAIL` (232) to `RAIL_SLIM` (88): each
  place's icon with its name under it, as the phone's tabs show them, the
  current one's icon in the hi-vis pill and Today's count over its icon, and
  Search as its magnifier (its name and Ctrl K in the tooltip). The house's
  name goes; the owner's rail keeps the sign over the Owner chip, lists each
  tab's pages under it in small words, and its foot is Back to my house's
  arrow. The same button, shrunk to its icon over the others (its name and
  keys in its tooltip), or Ctrl B again, unfolds it. It's one button: as the
  edge slides it moves between its two places, shrinking or growing, its
  word fading, while the old layout fades out and the new one fades in round
  it. Nothing sits beside the header's name.
  Its edge slides over `SLIDE` and the page follows, as a docked panel's
  does; it stays as it was left, on every computer you sign in on (your
  settings, 11 Dec), one setting for both rails,
  and the room it gives back is the page's: on a 1280 laptop Today keeps
  its two columns beside the chat folded. Never hidden altogether: the way
  back in would sit where back is. (Glyn: "should we make a collapsable left
  navbar for the laptop mode"; picked folds to slim, 6 Dec; "a separate
  button below the header", as Dagster's side bar has it, "a wider button
  that transitions to the little one", 12 Dec) *Backed by* shadcn's Sidebar
  (`collapsible="icon"`, Ctrl B) and Material 3's collapsed and expanded
  navigation rail, whose menu button sits over the icons in both.
- **The owner's pages have four tabs too:** Overview (with the Audit log),
  Inbox (with Deletions), Houses and Send (Messages, Notices, Promotions).
  A tab with more than one page has a switch at the top on a phone; on a
  laptop the open tab unfolds its pages beneath it in the side list. A new
  page joins a tab, never adds one. (Admin tabs A, 14 Nov)
- **At most two levels deep:** a tab, then a pushed page or a sheet.
- **Back goes where you came from,** whichever tab that was: Track record
  opened on House goes back to House, on Week to Week, on Today to Today; a
  housemate's track record goes back to them; the Privacy Policy opened
  from Settings goes back to Settings. It says so ("Back to Today"). The tab
  you leave goes back to how it was before, so its own tab still opens on
  its own page. A page that took another's place (the John list the chat
  opens) goes back to what opened the chat. A page nothing opened (a link,
  a refresh) goes to the page above it, its tab's home or its list
  (`useBack`). (Glyn, 6 Dec; was "always to the tab's home", #34) *Backed by* the HIG's navigation guidance and
  Nielsen's "user control and freedom".
- **A link someone was sent opens on what it's for, then asks them to sign
  in.** A join link shows the invite first, signed out: the house's name,
  how many live there and what it plays for (the stake and fines, or points
  only), one button, and a line saying sign-in comes next, so nobody makes
  an account before they know the house plays for money. Sign-in then names
  the house, and the same line shows again before Join. A link that opens
  nothing says so without asking anyone to sign in. (Opening an invite A,
  10 Nov; money before sign-in, Review card 3, 4 Dec)
- **Things you set together are on one page.** House's pages are House itself,
  The Wall, Johns (with their groups), Rules (with
  who the admins are), Time away (who's away, and booking yours) and House
  Pass. Nothing that is only yours sits under House. Settings, the fourth
  tab under a gear, has your name, look and sign-in beside help and
  leaving, and pushes Preferences (your days, best time and
  Johns you'd rather), Moving out and Your reports. (Settings tab B, 2 Dec) A merged
  page puts its two parts side by side on a laptop (`Pair`) and one after
  the other on a phone. An old link to a merged page lands on the page it
  joined (History, gone, lands on the Wall; Money by month on the Track
  record's Month, and someone's own record on the Track record with them
  picked). (House pages, 1 Nov; Track record as one view, 7 Dec)
- **House is one page in three parts, every part showing:** settling up
  while there's any, then Standings (one list: everyone's percent on time
  over the last 8 weeks and a bar a week, best first, with their streak,
  skips and swap ready, the month's money at the end of the row, and the
  key as the list's last line); History (rows only: Track record and the
  Wall); and
  The house (the Johns, the rules, time away, inviting, Ask Jonz usage and
  the House Pass, each a row that opens its page). Three columns on a
  laptop (`ColumnStacks`), one after the other on a phone, with no switch
  and no list of pages beside it. (House page A, 4 Dec; was four figures
  over the Table and the Wall, with a list of House's pages on a laptop and
  a switch on a phone) Standings is the only list of how everyone is doing:
  no second grid under History, no points table with a span switch.
  (Screen review, say each thing once, 5 Dec)
- **A kid's House is the same page, shorter:** pocket money, Standings,
  History, then "How the family runs" (the Johns, the rules and time away to read,
  "Set by your parents"). No invite, no Ask Jonz usage, no Pass. (A kid's
  House B, 10 Nov; House page A, 4 Dec)

## The title bar

- One 52pt bar on every tab: the page's name on the left, the sparkles (Ask
  Jonz) always at the right edge, the page's own `•••` just inside
  them. (Header A, #41)
- The bar holds only the title, the sparkles, the question mark and `•••`. A page's actions sit
  next to what they change. (Owner admin, 30 Oct)
- What a page says about itself (Today's date, Week's dates, the Wall's
  "What's happened, newest first", a housemate's role) is its first line,
  under the bar (`TopLine`), never a second line in the bar. (#41; Glyn,
  5 Dec)
- **Every bar is one line, the same 52 tall**, tabs and pushed pages alike,
  so opening a page moves nothing under the bar. A pushed page's back is a
  chevron alone at the bar's leading edge, on the words' line as every end
  icon is (below), then any button the page keeps on that edge (Ask Jonz's
  Your chats), then the title. It says where it goes to a screen reader ("Back to House") and,
  on a laptop, in the name under it when the mouse is on it. The same on
  every page with a back: House's pages, Settings', Track record's, the
  chat's and the owner's admin. (Glyn picked a chevron at the left over the
  chevron with its word and a bar naming where you came from, 5 Dec; was
  "‹ House" on its own line above the title, Focus, #17)
- **A tab's bar names the tab.** House's bar says HOUSE, as its tab does,
  so it sits on one line beside Help and the sparkles; the house's own name
  is the page's first line, under the bar, in the Lead's 22 as typed, over
  as many lines as it needs (`PageName`). (Glyn, 5 Dec)
- From `WIDE` the bar runs the full width of the content area; it isn't
  boxed to a centred column. (#59)
- **Every page's bar in a house has Help and the sparkles**, tabs and
  pushed pages alike (Settings, Preferences, the John list, a housemate):
  the question mark (Help, with the page's tour and Report a problem) just
  inside the sparkles (Ask Jonz, for whoever may use it). Only the chat's
  own bars leave the sparkles off: its page on a phone, and the panel, with
  Close at its edge. (Help and tours, 1 Nov; Glyn, on every page, 4 Dec)
- The bar's buttons are one group at the right edge, always in this order:
  the page's own button (`•••`, or Today's "You ▾"), the question mark, then
  the sparkles at the edge. Their 48 squares touch, with no gaps or margins
  of their own, so the space between glyphs is the same everywhere and a
  long title like THIS WEEK fits on a phone. Without the sparkles (a
  housemate) the question mark takes the edge. (Bar buttons A, 5 Nov)
- **The icons at each end of a bar sit on the words' line.** At either end
  of every bar (a page's, a panel's beside the page, a sheet's top, House's
  side panel's top), the outermost icon's line is `GUTTER + INSET` in from
  the edge, where the title and a card's words start: back's chevron, Your
  chats' clock, the sparkles, the question mark and Close alike, on a phone
  and a laptop, the owner's pages too. So icons and words share one line
  down the page, at both ends. A chevron or an X, drawn well inside its
  square, hangs out by that much, so its line lands on the words' line with
  the rest (`components/bar-ends.tsx`). (Glyn, 6 Dec: "B looks the most
  uniform"; was back alone 16 further out, over the cards' edge, and Close
  another 4 in)
- **A page's title is never cut off with "…".** Where it doesn't fit its
  line at 28 (THIS WEEK beside three buttons at 320, a housemate's long name),
  it goes a step smaller, the Lead's 22, still Black caps, on one line, so
  the bar keeps its 52 and lines up with the Ask Jonz panel's beside it;
  where that won't fit either, as small as it must be on one line, down to
  the RowTitle's 17; and only past that two lines of 16, which still sit
  inside the bar's 52, so the bar never grows. (Review card 4, 4 Dec; never
  grows, Glyn, 5 Dec)
- **The question mark and the sparkles are icons alone**, on a phone and a
  laptop, named only for a screen reader: no "Help" or "Ask Jonz" beside
  them. (Glyn, 4 Dec, in place of review card 4's names)
- Ask Jonz's bar follows chat apps (ChatGPT, Claude) and Apple's toolbar
  rules: Your chats (a clock) is the one button on the leading edge, on
  the words' line where Your chats' own back sits, before the title; New chat (a pencil) at the
  trailing edge. In the laptop panel Help follows New chat and Close is
  last, at the very edge: what puts a panel away is always the outermost
  button (`TitleBar`'s `end`). Icons only here: never words beside icons in
  a chat's bar. **The chat shows no title over it**, as chat apps' don't:
  its bar is only its buttons, the title kept for a screen reader
  (`TitleBar`'s `unseen`); Describe your house and Your chats keep theirs,
  which say what they are. Your chats has "‹ Ask Jonz" above its title,
  back to the chat. (Ask Jonz bar A, 7 Nov; Glyn, no title, 4 Dec)
- A panel docked beside the page (Ask Jonz, the owner's Ask Jonz) keeps
  its bar the page bar's 52 tall, so the two read as one strip across the
  window: Your chats' back is a ‹ on the leading edge in place of the clock
  (`TitleBar`'s `docked`), and the owner's Owner label is a chip on the
  chat's first line, not a second line in the bar, on a phone too. On a
  phone the bar is the page's own and keeps "‹ Ask Jonz" above the title.
- **A docked chat stays open from page to page** until its own close (or
  the sparkles) puts it away, as a laptop's sidebar does: changing tab or
  page never closes it. On a phone the house's chat is a page of its own,
  and the owner's covers the screen and puts itself away when one of its
  chips opens a page. (Glyn, 6 Dec)

## Laptop pages

- **The docked side panel:** a main column from the left, and a side panel
  docked at the window's right edge behind a hairline (`Columns`). The main
  column runs to the panel at any width (Today, Week and the owner's pages
  alike), so no room is left blank between them on a big screen, and a
  `Pair` or `Flow` in it shares that width out as on a page that fills the
  room. Nothing floats centred in empty space; a one-column page sits at
  the left. (Option C, #59; Laptop width B, 10 Nov) *Backed by* Material's
  list-detail and supporting-pane layouts and the HIG's split view.
- **The chat pushes the page over:** a chat docked beside the page (Ask
  Jonz, the owner's Ask Jonz) or a John being edited beside the John list
  takes its room from the page's main column, which is built for a phone
  anyway; the side panel keeps its width against the chat, so nothing on
  the page moves to a new place. A page keeps its two columns while the
  main column has a small phone's width (`MAIN_MIN`, 320: `COLUMNS_MIN` is
  the side panel, its gutters and that), so on a 1440 laptop with the chat
  open Today and Week stay in two columns. In a main column too narrow for
  a table, Week's Johns are the phone's groups, one a person, and an owner's
  busy list is rows (`tableWidth`). Only on a smaller window does the page
  go to one column, and that one column still fills the room up to the
  chat, never a phone-wide column with the room blank beside it. (Glyn:
  "the chat would just push the this week over", "take the space from the
  left side as its mobile optimized"; picked push, 6 Dec)
- **Today on a laptop:** Next up (under the day's line) runs across the
  whole main column, its plate and Mark done edge to edge, with the rest of
  your week and the page's quiet lines under it; what the house wants of
  you (Needs you, On call, This week) is in the panel, and stays there
  beside the chat with Jonz. With no room for the panel (a smaller window
  with the chat open), Next up runs across the page and the rest of your
  week sits beside what the house wants of you and This week (`Pair`)
  where the two fit, else they follow in the phone's order. (Laptop width
  B, 10 Nov; Today on a laptop A, 10 Nov; push, 6 Dec)
- **No empty panel:** a panel with nothing in it isn't drawn, not even its
  hairline. Before the first deal (or in a week not out yet) Today has no
  week for This week and usually nothing else for the panel, so Next up
  (the setup card) runs across the page, up to `FILL_MAX`, and nothing is
  set beside an empty column. (Today before the first deal, 11 Nov)
- **The owner's pages use the whole room:** their lists are tables, so the
  main column running to the panel suits them. (Owner admin, 7 Nov; Laptop
  width B, 10 Nov)
- **The owner's send pages are list first** (Messages, Notices,
  Promotions): everything sent or made as the page's list, and the way to
  a new one over it (New message, New promotion, New notice, a new notice
  starting as Something's wrong, its kind the editor's first choice). On a
  laptop the new one is written in the side panel, what it will look like
  under the form, and a sent message opens there in the form's place, the
  form keeping its words; on a phone New is a page of its own (Notices'
  short editor a sheet) and a sent message a sheet. The old All sent and
  All promotions links land on the list. (Owner: Messages A, 10 Nov) *Not*
  the form as the page with the last few under it: three send pages then
  had three layouts. *Not* Notices' three tiles (Something's wrong, An
  offer, News) in place of New notice: one page laid out unlike the other
  two (Review card 4, 4 Dec).
- **A page a phone pushes from a list opens beside the list on a laptop,**
  never in one column with the room blank beside it: an owner's house or
  report beside its table, a housemate's track record (you, to start)
  beside the grid, a Guide topic (the first, to start) beside the topics.
  The open one in the list has an ink edge (no fill), and clicking
  down the list changes what's beside it without leaving the page. A link
  to the pushed page lands on the list with it open; on a phone it's still
  a page of its own. (Owner admin, 7 Nov; Laptop width B, 10 Nov) *Backed
  by* Material's list-detail layout and the HIG's split view.
- **What's open beside a list stays in view as the list scrolls** (a
  Guide topic, a housemate's track record): it rides up with the page to
  a `GUTTER` under the bar and holds there (`Pair`'s `stays`), so scrolling
  down a long list never carries it away. One taller than the window ends
  at the window's foot and scrolls on its own, and something new opened
  there starts at its top. The owner's lists already do this, as their side
  panel is its own column (`Columns`). (Glyn, 5 Dec) *Backed by* Material's
  list-detail layout, whose two panes scroll on their own.
- **A page to read lists its sections beside the words on a laptop** (Help,
  the Privacy Policy, the Terms): On this page, a row per heading, and the
  words beside it in one column in their order, about a phone's width; a
  heading jumps to its section. On this page stays in view as the words
  scroll, as what's open beside a list does, scrolling on its own where
  it's taller than the window (the Privacy Policy's 15 rows). On a phone,
  the words alone. (Laptop width B, 10 Nov; stays in view, Glyn, 5 Dec) *Not* the sections as cards in columns: a page meant to be
  read in order then reads across and down.
- **A page to read is written in Markdown** and drawn as Ask Jonz's replies
  are (`Doc` in components/reply): steps as a numbered list, the names of
  buttons and places in bold, links inside the sentence, and an address to
  paste as a fenced line, which shows with Copy beside it (`CopyLine`).
  (Help formatting, 12 Nov) *Not* MDX or raw HTML: one renderer for every
  page, on the web and the phone apps.
- Things side by side share a top edge: the page's first line sits in the
  main column so a bare card in main lines up with the side's first group.
  (#48)
- **No scrollbars drawn**, on any page or panel: scrolling areas scroll by
  wheel, trackpad, keys and touch with no bar beside them, as on a phone and
  a Mac's trackpad. A mouse (or Windows, or macOS set to show them always)
  would otherwise draw a light bar down the right edge, even at night. One
  rule in `public/index.html` covers every page. (Stray scrollbar, 12 Nov)
- A list and its side panel scroll separately; the search box, count and
  column names stay pinned while rows scroll. (Owner admin, 31 Oct, #82)
- One right-hand slot: Ask Jonz and an open John share it, and opening one
  closes the other. (#44)
- The House tab is one page; its other pages push from its rows, with
  the bar's back chevron to come back. (House page A, 4 Dec; was a list of its pages
  down the left, House workspace B, #44)
- **House's pages fill the room** (`Screen` with
  `fills`), up to `FILL_MAX` (1600), with our own sections (the name above
  a grey group) side by side. `Flow` shares out a page's sections of one
  kind (a housemate's record) into as many columns
  of at least `COLUMN_MIN` (352) as fit, two on a 1440 laptop and three on
  a 1920 screen, each to the shortest column so the columns end near each
  other. `Pair` puts two stacks side by side: what a page gives or explains
  beside what you choose. A page's own tools sit at the top right over the
  columns (Add a John, with the week's Johns and points). The John list is
  the exception to `Flow`: its kinds go one under another, full width, each
  John a line of lined-up columns, with the groups beside the re-deal under
  them (John list C, 13 Nov; see [lists](lists.md#rows)). On a phone, and
  where two columns don't fit, the same sections stack in their phone
  order. (House pages, 1 Nov) *Not* the section names hanging in a column
  left of their groups, one wide column, or cards on a blank page: each
  leaves the room unused. *Backed by* Material's canonical layouts (feed
  and supporting pane), which fill a wide window with columns rather than
  stretching one.

## Phone pages

- **A phone page that runs past about two screens is split, not shortened:**
  a `Segmented` switch at the top shows one half at a time, each a whole
  thing to do (see what's going on; set it up). (House on a phone B, 10 Nov)
  House is the exception: one page whose parts each show a few rows and
  open the rest, so it reads top to bottom without a switch. (House page
  A, 4 Dec)
- What is a side panel on a laptop is a pushed page or a sheet on a phone.
  (Owner admin, 30 Oct)
- **The kitchen board has no tabs,** on a phone, a tablet or a laptop (no
  rail either): it fills the screen, and its way out is Back to House,
  held for 2 seconds. (Screen review, board A, 5 Dec)
- Content keeps a 16pt gutter (`GUTTER`) and is capped at `CONTENT_MAX`
  (680) on a phone or tablet. (Focus, #17)
- **Words start on one line down the page.** A card starts at the gutter
  and its words `INSET` further in; words that sit on the page itself (a
  section's label, a panel's title, a list's count, a note, a link) start
  on that same inner line, never out at the card's edge. Boxes (a card, a
  search box, a field, a button) start at the gutter. (UI review small
  fixes, 10 Nov) Every key starts on that line too: Standings' and Track
  record's sit there, and Week's spreads from it to
  the bar's right end, never centred in the card. (Glyn, keys, 5 Dec)

## Sheets and menus

- A `Sheet` rises from the bottom on a phone and sits centred over a scrim
  from `WIDE`. **One sheet at a time:** it changes its own content rather
  than opening a second. (Focus, #17) *Backed by* the HIG's sheet guidance
  (avoid stacking modals) and Material's bottom sheets.
- **A choice from a short list** is a `Select`, its list floating under
  its box (the small one beside a heading). Not a segmented switch squeezed
  into a label line.
- **An explanation opened from a line or a row** (fair shares, how points
  work) is a `Popover`: a card beside it on a laptop, a sheet on a phone.
- A `Segmented` switch never cuts its words or runs off its panel: where
  four choices won't fit one row of a side panel or a phone, it wraps in
  equal parts (`perRow`, two to a row for a notice's Ends). (UI review small
  fixes, 10 Nov)
  (Table B, #48)
- A tap on a day, a John or a Wall item opens its sheet; a sheet opened
  from a link scrolls to what the link named (`openAt`). (Who's away F, #23)
