# Bring Jonz to your next house

Item 1 of the growth spec. Every lease that ends sends three or four people
into new houses, each of whom already knows Jonz. The goal is for one in four
people who move out to start Jonz again in their new place.

## What it does

- **A moving-out date.** House, You, Moving out picks the day from the same
  calendar as time away (today or later, within a year), and "I'm staying
  after all" clears it. The Wall says "Sam moves out on Tue 30 Jun". From
  that day the deal gives them nothing (they're away for good from it; a week
  that starts on or after it leaves them out altogether, shares included).
  Today says "You move out on Tue 30 Jun ›", and from the day itself "Moving
  day. Leave Flat 3 from House when you're ready ›", to the foot of House.
  Leaving stays where it was, with its cost and its hand-over.
- **Settle up before you leave.** Someone who still owes money from
  forfeits already split can't leave, or hand over and leave, until it's
  marked paid: Leave's sheet says what they owe and "Settle up on House
  first. Once it's marked paid, you can leave.", with only Cancel under it,
  and the database refuses it too (`settle_first`). Money owed to them
  doesn't hold them back, and this month's forfeits aren't owed by anyone
  until the month is split. An admin removing someone, the moving-out day
  and deleting an account still go ahead whatever is owed; that money stays
  to settle up with someone who moved out (docs/specs/one-ledger.md).
- **The day after, the clock moves them out.** Someone still in the house
  the day after their date leaves as if they had pressed Leave themselves:
  the same Wall post, the same move, the same Moving on screen when they
  next open the app. Until then a flag, a John handed on by someone going
  away, a vote and a month's shares could all still land on a person who had
  gone.
- **Leaving passes their Johns on.** However someone leaves (themselves, an
  admin, the clock, or their account deleted), each John of theirs that
  isn't due yet goes to whoever stays, picked as time away at short notice
  picks: of the people who share it and are home that day, whoever has least
  that week. With nobody to take one it is skipped, and nobody is marked
  down for it. The Wall's post says how many: "Moving out. 2 Johns passed
  on, 1 John skipped". On-call Johns get someone else on call the same way.
- **Moving on.** Leaving lands on the welcome screen as before, which is now
  the Moving on screen while the house you left can come with you (90 days):
  "Start Jonz in my new place" (the one amber button) and, under "I have an
  invite", the invite field. Starting names the new place and copies every
  John on the old list as it stood: points, repeats, days, times, photo,
  on call, done together, keeps its day. Groups stay behind, since they name
  people who aren't coming. The new house is set up as any new house: tidy
  the list in Describe your house, invite, deal week 1.
- **One reminder.** Two weeks after leaving, if they haven't started or
  joined a house, one push: "Settled into your new place? Bring Jonz with
  you." Only one per move, never after 30 days; it answers to the reminders
  switch and waits out quiet hours.
- **For the people who stay.** While a housemate has a date, and for 30 days
  after the last one left (until someone moves in), Today asks "Someone
  moving in?" with "Send the invite", which opens the join card.
- **Measured.** Each move is a `moved_on` row: who, the house they left and
  when, and later the house they went to and how (`copied`, `started` or
  `joined`). Houses that came from a move are the rows with `how` set.

## The House Pass

The buyer's Pass comes with them, and the Moving on screen offers leaving it
with the old house instead: see `docs/specs/house-pass.md`, Moving out.

With the Pass, Moving out offers a move-out record once the day is set: one
PDF of the house's record since you moved in, with every photo-proofed John
(`docs/specs/house-pass.md`, Move-out record).

## Data

- `members.moving_out_on` (date), set only by `set_moving_out(p_on)`, which
  posts a `moving_out` event (`data.on`, null for staying after all).
- `moved_on` (RLS: your own rows, read only). `remove_member` writes one when
  you leave yourself (handing over included), or when an admin removes
  someone who had a date, and posts `moved_out` (`data.who`, the name, since
  the house can't look it up once they've gone; `data.handed` and
  `data.excused`, how many Johns passed on or were skipped, when any were).
  `create_house` and `join_house` fill in the newest open row
  (`record_moved_on`).
- `member_leaves(p_house, p_user, p_by, p_at)` is the leaving itself, for
  `remove_member` once it has checked who is asking and for the clock.
  `pass_on_johns(p_house, p_user, p_at)` hands the Johns on, and
  `finish_account_deletion` calls it too. `move_out_due(p_house, p_at)` is
  the clock's, first thing in `tickHouse`: everyone whose date was before
  today, by the house's own day. All three are the server's only.
- `moving_on()`: the open move the Moving on screen offers (house, name,
  John count). `start_house_from(p_from, …)`: `create_house`, then the copy;
  refused (42501) for a house that isn't on your own open move.
- The engine: `stillHere` and `movingOutAway` (core `moving.ts`) in
  `dealWeek`; `remindMovers` after every house in `tickAll`.

## Edge cases

- The last one out: the house closes as before; they still get a move.
- Leaving again before moving on: the newest move is the one offered.
- An empty old list: the Moving on screen offers starting a house without
  promising Johns, and the new-house screen is the plain one.
- Re-joining the house you left doesn't count as moving on.
- Someone removed by an admin without a date gets no move and no reminder,
  and the Wall says nothing, as before; their Johns still pass on.
- A John already due when they leave stays in their name: it can still be
  covered, and a late or missed one is theirs to pay for. One they ticked
  stays theirs too.
- A John handed to them by someone away, then passed on again, still goes
  back to its owner if the time away is cancelled.
- Nothing passes to someone who will have moved out by the day it's due, or
  who is away that day, or who already has a place on the same shared John.
- An open ask to swap with the leaver goes with them.
- Undoing an admin's removal puts the person back; Johns already passed on
  stay where they went.
- The only admin's date passes with others still in the house: whoever has
  lived there longest and signs in becomes admin, as when the only admin's
  account is deleted. In a family, or with nobody who signs in, they stay
  until they hand over themselves.
- The last one in a house is moved out like anyone, and the house closes.
- No push of its own: the Johns passed on are reminded as any John is, from
  the start.

## Platforms

The same on iOS, Android and web. The reminder is web push today and native
push once Phase 12 lands; there's no button on it.

## Done when

- [ ] Set, change and clear a moving-out date; the Wall says each.
- [ ] A week dealt after the date leaves the mover out; a week across it
      gives them nothing from the day.
- [ ] Leaving shows Moving on; starting copies the list; joining by invite
      works from it.
- [ ] The reminder arrives once, two weeks on, outside quiet hours.
- [ ] Housemates see "Someone moving in?" and can send the invite.
- [ ] Leaving with Johns not yet due passes each to whoever stays with least
      that week, or skips it with nobody home; the Wall says how many.
- [ ] The day after a moving-out date the clock moves them out, once, and a
      house never loses its only admin that way.
