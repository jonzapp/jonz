# States and feedback

## Where a John has got to

**One status map,** `STATUS_MARK` in core, for Today, Week, the John sheet
and the Wall: upcoming shows nothing; due soon an outline mark with a clock;
done a green tick; late a hazard clock and "Late"; overdue a hazard
triangle; missed a hazard X; disputed a hazard flag; excused a quiet shield.
Overdue and missed rows also wear the 4pt hazard edge. Today's next John's
plate turns hazard once it's overdue. (Focus, #17; #60)

**A tick counts as done at once.** While the others can still question it,
it is counted and marked as done (the Week's bar, a person's "1 of 2 done")
and its row says so in a quiet line, "questions close tomorrow
18:40", never "checking" or "stands in 24h". It stays out of the Done fold,
where its Undo and Dispute are, until the question closes. (Tick counts as
done, 4 Dec)

## Waiting

Every wait in Jonz looks one way (loading kit, picked 9 Nov). Nothing shows
for the first third of a second (`WAIT_DELAY`, 300ms), so a fast read never
flashes; once something shows it stays at least another 300ms (`WAIT_MIN`),
so it never blinks. Outlines breathe gently, all together, and hold still
when the phone asks for reduced motion. *Backed by* Nielsen's "visibility of
system status", NN/g on skeleton screens versus spinners (skeletons for
whole pages, a spinner only inside the control that is busy), and Material's
progress indicators (a linear line for a list refreshing in place).

- **A page's first read** shows the page's own shape in outline: its plate,
  its section labels and groups, rows as soft bars where the avatar, title
  and meta line will land (`Waiting` with pieces from `outline.tsx`). Never a
  spinner in empty space.
- **One part of a page** (the Table, the Wall, the Stake) keeps its real
  label, and its group holds outline rows until it has read, so the rest of
  the page can be used and nothing below it jumps.
- **A panel or a sheet** (an admin panel, Reset, Delete account, Ask Jonz
  opening) shows its heading, text, rows and buttons in outline, like a page.
- **A button after a tap** puts a spinner where its icon was and its words
  say what is happening ("Marking done", "Leaving", "Sending"). It keeps its
  colour, so it reads as working, not switched off; the other buttons in its
  row go pale until it's done. It can't be tapped twice. (`Button busy`,
  `busyLabel`; lint: `jonz/busy-not-disabled`.) The tick box spins the same
  way.
- **A tap in a list waits on its own row.** Each row has a move of its own
  (`useMove` in the row, not the list), so only the row tapped goes busy;
  the rows beside it stay as they were and can still be tapped, and a
  refusal shows under the row it came from. (On call, 7 Dec: ticking
  Kitchen tidy greyed Garbage out too; Glyn: "it needs to be separate")
- **A long list finding a new search** shows it heard you from the first
  key: the search box's magnifying glass becomes a spinner and the count
  says "Searching…" (never the last search's number, which would pass for
  this one's) until the answer is in. After 300ms the old rows dim and a
  thin line runs under the box (`SearchLine`, `Dimmed`), so you keep your
  place. Nothing on the page moves while you type: the box's suggestions
  float over the rows, and words alone, which the list already searches as
  you pause, offer none. The box is never drawn afresh while you type in
  it, whatever the list does (no match, rows back), so the cursor stays.
  Loading more at the bottom is the list's foot ("Loading more"),
  unchanged. (Search loading A, 10 Nov)
- **A photo** holds its space as a box in the outline's tint, breathing,
  then fades in over 200ms (`Photo`). Nothing below it moves. An avatar shows
  its initials, then fades to the photo.
- **Opening Jonz** shows the J sign in the middle of the page's ground, Day
  or Night, as the phone apps' splash does: drawn in the web page itself
  (`public/index.html`) so it shows at once, then by `StartSign` until the
  app is ready. Never a white page.
- **An empty state** shows only after a read has finished with nothing in
  it, never while it is still reading. It says so once, with nothing to
  explain under it: before a house's first deal, Standings says "Nothing
  dealt yet" (or the day week 1 starts) and shows no rows of dashes and no
  key. (Screen review, a new house, 5 Dec)
- **A chat never opens on nothing:** under Jonz's greeting, three questions
  to tap ("Who has what this week?"), each sent as written; they go once
  the chat has begun, and aren't offered where the house can't ask. (UI
  review small fixes, 10 Nov)
- **Waiting on the AI:** three square ticks fill in turn with a shimmering
  step line, then fold to "Thought for 5s", which opens to the steps.
  (Thinking A, #69)

A spinner on its own is only for the kit's pieces (a busy button or tick,
the list's foot); anywhere else the lint rule `jonz/no-bare-spinner` stops
it.

## Mistakes

- **A done-type tap can't fire twice,** and a mistake can be undone from the
  same place it was made. (On-call taps, #62) *Backed by* Nielsen's "error
  prevention".
- **"Are you sure?"** (`ConfirmSheet`) only for a move that can't be undone.
  Everything else happens at once and offers Undo. (Undo, #47) *Backed by*
  NN/g: confirmations used for everything get tapped through unread.
- **Changes someone else drafted (Ask Jonz) wait on one card,** sorted by
  what they do: Taking off first, with the hazard minus, so a loss is never
  missed under the adds; then Changing, before → after; then Adding. Each is
  ticked and can be unticked; one button applies the ticked ones. (Ask Jonz
  edits, this PR) *Backed by* Nielsen's "visibility of system status" and
  "user control and freedom": the person sees every change and its effect
  before it happens.
- **An error** says what went wrong and what to do, in one sentence, with Try
  again where trying again can help. Refusals from the database come through
  `humanError` in core, never as the database's own words. A read that fails
  shows `ReadFailed` (the sentence and Try again) in its place, in a panel or
  a sheet too. (AGENTS.md; loading kit, 9 Nov) *Backed by* Nielsen's "help users
  recognise, diagnose and recover from errors".
- **A button never sits pale without saying why.** Pressed with the name
  still empty, Start your house's Create says "Give the house a name
  first." where its errors show, and No house yet's Open says "Paste the
  invite link or code first."; Moving out's reads "Pick a day first"
  until a day is picked, then "Move out on Mon 14 Dec". (Review cards 3
  and 4, 4 Dec) *Backed by* NN/g: disabled buttons don't say why.
- A screen that throws shows the root error page with "Try again".
  (AGENTS.md)

## Motion

Short and gentle, only to show where something came from or went, or how
much there is. Nothing moves for its own sake, and words never do. (Glyn
picked motion B, 6 Dec)

- **A panel slides in from the window's edge** and pushes the page over as
  it comes, over 200ms (`SLIDE`): the chat with Jonz, the owner's Ask Jonz,
  and a John or kind being edited beside the John list. Closing, it slides
  back off the same way and the page follows it (`SlidePanel`). The page is
  never covered, and never drawn laid out for the room it had a frame
  before.
- **A sheet rises from the bottom while the page behind it dims where it
  is:** the scrim covers the whole window from the start and fades in as
  the sheet slides up over 200ms (`SLIDE`); closing, the sheet slides back
  down, still showing what it showed, as the scrim fades out. Only the sheet
  moves, never the scrim. On a laptop the dialog fades in and out with the
  scrim (`Sheet`). (Glyn, 9 Dec: the grey slid up with the Help sheet)
- **Bars fill in the first time they show:** a progress fill grows from
  nothing to its part, Week's summary bar grows from the left, and a row of
  week bars (Today's weeks, a Track record row) rises one bar after
  another, oldest first, the whole row in within about half a second
  (`GROW`, `useFirstShow`, `wave` in `components/motion.tsx`). After that a
  fill moves to its new part in 300ms; coming back to a page doesn't play
  it again.
- **A menu drops from its button** (150ms, `DROP`) and **a message rises
  from the foot** (200ms, `RISE`), fading in as they come (`Arrive`).
- **A tick box pops** into place as it's ticked, not when it shows already
  ticked (`usePop`).
- **Words, rows, lists, a John's status and changing page hold still.** A
  phone pushes its pages as the phone does; a laptop changes the page in
  place.
- **Reduced motion stills all of it** (the phone's or the browser's
  setting, read once for the whole app by `useReduceMotion`): a panel or a
  sheet is simply there, a bar at its length. The end-to-end tests ask for reduced
  motion, and `client-motion.spec.ts` checks the movement itself.

*Backed by* the HIG's Motion and Reduce Motion, WCAG 2.3.3, IBM Carbon's
motion (productive motion of 150 to 240ms, things entering one after
another), Atlassian's motion guidance, Material's bottom sheets and iOS's
sheets (the scrim fades, the sheet slides), and the charts in Apple Fitness,
Apple Health and Duolingo, which grow in on first show. *Not* motion on
every page change, or numbers counting up.

## Tours

A tour dims the page and lights one part at a time with an amber ring and a
card beside it: a title, a sentence, and Skip, Back, Next (Done on the
last). Five steps at most, each title 32 characters and each sentence 140.
You start tours from Help; the only one offered is Today's, once, to
someone new, as a card on Today (never a pop-up over it) or, before their
first Johns, as a step of their first days (below). A tour never asks
you to tap the page: it shows, then gets out of the way. (Help and tours,
1 Nov)
*Backed by* Chameleon's tour data (tours you start finish twice as often;
3 to 4 steps finish best), Adobe Spectrum's coach marks, NN/g on help.

**Reminders are offered once,** in the tour offer's place and shape and
never beside it: "Get a reminder before a John is due?", with Turn on
(outlined, so Today keeps its one amber button) and Not now. Either answer
puts it away for good, on every device. It shows only where reminders can
work and are off, after the tour's offer, never during a tour, and not
while a new house is being set up: there, Turn on reminders is a step of
the setup card, ticked once they're on, saying why when the browser says
no or can't. An iPhone's browser takes them only from the home screen, so
there the offer says so and has Show me how instead of Turn on: three steps
in a sheet, which the setup card's step opens too and Settings' Reminders
shows itself. Seeing the steps isn't an answer. (Screen review, reminders A,
5 Dec; the review by the app's goals, 26 Dec) *Backed by* NN/g on
permission requests (ask in context, once, with the reason first) and the
HIG's advice to ask for notifications when the value is clear.

**Someone new knows what this is and when it starts.** An invite opens with
what Jonz does and what a John is, then who lives there and when your first
Johns come, then the money. Shared, it's a sentence with the link, never a
bare address. Until your first Johns, Today has a card in Next up's place
(`FirstJohnsCard`): "Your first Johns come Mon 28 Dec" (or who deals them,
before the house's first deal), how many quick things there are before then,
and those as rows with a box, ticked once done: look round Jonz (Today's
tour), say what suits you, turn on reminders (left out where the browser
can't have them). The tour's and reminders' own offers wait while they're
steps here. It goes with your first Johns; a week off later is the plain
card. (The review by the app's goals, 26 Dec) *Backed by* NN/g on empty
states (say what will be here and give a way on, not "nothing here").

**A box is a step, and a step is counted.** Where a card counts its steps, a
row that's another way to do one of them comes right under it, starts with
"Or", and has its icon and no box: Add your Johns, then Or describe your
house. (The review by the app's goals, 26 Dec)

**Nobody's week is dealt in silence:** with reminders off on every device,
your Johns come by email each week instead, until you stop it from the
email's foot or Settings (docs/specs/week-email.md). (The review by the
app's goals, 26 Dec)

## Notices

An owner notice is a banner in its kind's colours across the top of the app;
the same notice in an email is the Panel shape. (Owner admin #72; email
Panel, 31 Oct)

## Ask Jonz's warnings

Every warning in an Ask Jonz chat looks the same (`components/chat/chat-notice.tsx`):

- While the chat can carry on, one line over the message box (`ChatNotice`):
  an icon, one plain sentence, and a chevron to what to do about it. Only one
  shows, the most urgent: the week's Ask Jonz running low, then the chat
  getting long.
- Once nothing more can be sent, a card in the box's place (`ChatStop`):
  what stopped it, a full hazard bar when it's a limit that comes back,
  what comes next, and its buttons. The week used up (the house's, your
  half, or your account's), the chat full, and changing a list without the
  House Pass all use it.
- A long chat sums up its start and carries on: a quiet line across the
  chat ("Jonz summed up 38 earlier messages") opens to the summary;
  everything above it stays to read. A new chat carried on from a full one
  opens with the same line ("From your last chat").

A new warning uses one of the two; it never gets a look of its own.
(Long Ask Jonz chats, option A, 12 Nov)
