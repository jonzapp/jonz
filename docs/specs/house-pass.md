# The House Pass

## What it does

One subscription per house. Any housemate can buy it, and everyone in the
house gets the extras: the Stake, the Table and its perks, photo receipts,
history beyond four weeks, a monthly report by email
(docs/specs/month-report.md), and a move-out record. Running a fair house
stays free for every house: the deal, the housemate check, reminders,
covering, on-call Johns and time away. No ads.

Every new house gets the Pass free for its first 30 days. The houses made
before the Pass locked (11 Nov 2026) got it free for good (plan `founding`).
There is no lifetime Pass for sale: on 2026-11-11 Glyn dropped the Founding
Pass ("I don't want to promise a lifetime membership"). A free Pass for good
is only ever a gift, from a Promotions gift named for someone's email.

## Plans

| Plan | USD | GBP | EUR | CAD |
| --- | --- | --- | --- | --- |
| Yearly (the default) | 39.99 | 29.99 | 39.99 | 54.99 |
| Monthly | 4.99 | 3.99 | 4.99 | 6.99 |

`PASS_PRICES` in `@app/core` (`pass.ts`) holds these until the stores give
their own local prices.

On 2026-11-11 Glyn lowered Yearly from
$49.99 to $39.99 and Monthly from $5.99 to $4.99 (and the same step in each
currency), moving the Stripe lookup keys to new prices; a subscription on an
old price keeps it until it ends.

Fair by design: the free version runs a whole house on its own, and the
Pass page says where the money goes. Once its free month or plan has ended, a
house that can't pay can email for a free Pass (the "Ask for a free Pass"
link); give it with a Promotions gift named for their email.

## Inputs and outputs

- `houses.pass_plan` (`trial`, `monthly`, `yearly`, `founding`),
  `houses.pass_until` (null only for Founding) and `houses.pass_buyer`.
  Written only by the service role; housemates read them with the house.
- `@app/core` `pass.ts`: `passOf`, `hasPass`, `passLine` and
  `passOffers`. A house without the Pass has lost the extras since 11 Nov 2026
  (`20270106090000_pass_on.sql` made every house made before then a
  Founding house). The database's own `house_has_pass` answers the same
  question for its checks. Staging's Demo House starts with its free month
  ended, so the locked app can be tried there.
- House shows Free and House Pass (`PassSection`; the Family Pass in a
  family): six groups in plain words, `freeGroups` then `passWords().extras`
  from `@app/core` `family.ts`, with a Free and a Pass column of ticks. Its
  last row says where the house stands (and, during the free month, about
  what the Pass costs each person a month) and pushes `/house/pass`: the
  promise, the same groups, and the plans. On a phone it is under Setup and
  you; on a laptop, under the Table and the Wall.
- The Pass's groups: Put money on it (the Stake, the Table and its perks),
  Proof, not arguments (photos, every week on record, track record, the
  monthly report, the move-out record) and
  More help from Jonz (five times the Ask Jonz pool, changing the list with
  Jonz). A family's are Pocket money, Kid profiles, Proof and More help.
- The site's Pricing page (jonz.app/pricing, `docs/specs/site.md`) says
  the same groups, prices and lines for anyone without a house, in their
  own money; it reads them from the same functions, so it can't drift.
- Stripe's `house_pass` product carries the promise as its description
  (live and test), so Checkout shows it.

## Buying on the web

Built straight on Stripe, so it doesn't wait for the stores. The iOS and
Android apps never link out to the web price.

- On the web, with `EXPO_PUBLIC_PASS_CHECKOUT=on`, the plans on the Pass
  page are buttons. One sends the browser to Stripe Checkout
  (`pass_checkout on /v1`), in the house's currency, carrying the house
  and the buyer. Any housemate can buy.
- Bought during the free month, Yearly and Monthly first charge when the
  free month ends (`passFirstCharge`; Stripe needs at least two days), so
  nobody pays for days the house already has.
- Stripe's webhook (`POST /api/stripe/webhook`) checks Stripe's signature,
  reads the subscription again from Stripe, and writes the house's Pass by
  `passAfterSubscription`: a live subscription (active, trialing, past due)
  runs the Pass to the end of its period; an ended one stops it then, and a
  house still in its free month keeps the rest of it. (A one-off Founding
  payment, from before it came off sale, still makes the house free for good.)
- `house_pass_billing` (service role only) holds the house's Stripe
  customer and its current subscription. Events for any other subscription
  leave the Pass alone, so an old plan ending can't undo a new one.
- The buyer, and only the buyer, gets Manage plan: Stripe's billing page,
  to switch plan, change card or cancel (`pass_billing on /v1`).
- Only Yearly and Monthly are sold; checkout refuses `founding`, which /v1
  still accepts so the contract only grows. A house on a paid plan is
  offered nothing (the buyer has Manage plan); a house free for good nothing.
- Back from Checkout (`/house/pass?bought=1`) the page says thanks and reads
  the house again every few seconds until the Pass shows.

## Moving out: the Pass moves with the buyer

The Pass belongs to whoever paid for it, and covers the house they live in
(`supabase/migrations/20261108090000_pass_moves.sql`).

- The buyer leaving themselves takes it (the default). It waits on their
  `moved_on` row, its Stripe ids in `moving_pass_billing`, and the house they
  left keeps the extras for 30 days as a free month (`trial`), so it can buy
  its own. The Wall says "Ben moved out, and their House Pass went with
  them. The house keeps the extras until Sun 29 Nov."
- The next house they start or join gets it (`record_moved_on`), unless it
  has a paid Pass or a free Pass for good of its own; then it keeps waiting. Re-joining
  the old house brings it back there.
- The Moving on screen says the Pass comes with them, and offers "Leave it
  for Flat 3 instead" (`leave_pass`): it goes back on the old house to the
  end of what was paid, then stops renewing.
- A Pass moves at most once every 30 days; within that, leaving leaves it
  with the house. A free Pass for good a house was given (no buyer) stays.
- An admin removing the buyer leaves the Pass with the house.
- Stripe never hears of a move. The webhook finds a subscription's house by
  `house_pass_billing.stripe_subscription`, then a move carrying it (whose
  renewals it writes on the move), and only then `metadata.house_id`.
- The clock (`lib/pass/moves.ts`, from `/api/cron/tick`) stops a Pass
  renewing once it's left with the old house, or has waited 30 days for a
  house ('lapsed'; it can still go on a house while what was paid lasts).

## Split the Pass

Glyn's pick on 10 December 2026 (the tuned House Pass, money model doc
https://claude.ai/artifact/CgaQ2VR7Z8kDvPJTxYU4uw): the Pass's cost can go
into the house's month-end money, so each housemate owes the buyer a part
instead of one person paying for all. Jonz still moves no money. The buyer
turns it on and off; it starts off (Glyn: "the buyer should be able to turn
that off and it should default to off").

- What the buyer paid is kept from Stripe's `invoice.paid` event
  (`apps/api/lib/pass/payments.ts`) in `pass_payments` (service role only):
  the amount Stripe took, after any promotion, the time its plan's line paid
  for, and who paid. A free month's invoice (nothing taken), another stage's
  and a Pass its buyer is carrying to their next house aren't kept; the same
  invoice twice is kept once. The webhook endpoint must send `invoice.paid`
  (DEPLOYMENT.md).
- `houses.splits_pass` (default off), kept over time in
  `house_rule_changes`, so a month splits by the rule at its end. Only the
  buyer changes it (`set_pass_split`, `PATCH /v1/houses/{houseId}/pass/split`;
  anyone else is refused `not_buyer`), and the house is told
  (`wall.tell.rule.splitPass`).
- The ledger works the split out on every read
  ([one-ledger.md](one-ledger.md), "Split the Pass"): a yearly payment in
  twelve parts from the month it starts (the odd pennies in the first
  months), a monthly one in its month, only in the house's currency. A
  month's part is split between everyone who shares that month's money (as
  its forfeits): each owes the buyer an equal part, rounded down, and the
  buyer keeps the odd pennies. It is owed once the month closes, so it
  shows in Settle up with the month's forfeits; the clock closes a month
  with nothing but the Pass in it too.
- Nothing is split in a family (the parents pay), in a house of one, while
  the buyer doesn't live here, or in a month that ends with it off.
- On screen: the Pass page says what it would come to each before buying
  ("Whoever buys it can split it with the house: about $0.83 each a month
  for the 4 of you"); once bought, the buyer has the switch in Plans ("Split
  it with the house") and everyone else a line saying what they owe the
  buyer while it's on. Where Standings is locked, the row to the Pass page
  says what it comes to each if split. A closed month's sheet gives each
  person's part ("House Pass −$0.83", the buyer's "+$2.49") with their
  month, and one line for who paid for it and how it was split. Amounts
  before buying are "about", at the list price; the month's money is what
  was paid.
- Not handled: a refund. Stripe refunds are rare; the split stays as paid
  (tell support, who can let the month off).

## Move-out record

Glyn picked it on 2026-12-10, with the tuned House Pass (the money model
doc). One PDF of the house's record since you moved in, with every
photo-proofed John, to show a landlord or your next house. Jonz still holds
no money and sends nothing anywhere: you get the PDF and share it yourself.

- Offered on Moving out (`/you/moving`) once you've set your moving-out
  day: "Get my move-out record" makes it, then "Open my move-out record"
  opens it (two taps, since a browser blocks a page opened after a wait).
  Without the Pass it's the Pass's locked row, to the Pass page.
- `move_out_record` (`POST /v1/houses/{houseId}/move-out-record`, entitlement
  `moveOut` in `PASS_FEATURES`): a read, so the executor refuses it without
  the Pass (`pass_required`). It reads the house's record as you
  (`house_record`), works out the words with `moveOutRecord` in `@app/core`
  (`move-out.ts`), fetches the photos as you, and draws the pages
  (`apps/api/lib/move-out`, pdfkit, Overpass, the sign).
- What it says: the house, your name, the day you moved in to your
  moving-out day (today if none is set), when it was made, how the house
  checked ticks (the kind's own sentence), the totals, who did what (as the
  Track record counts it, you first), week by week (Johns done of those
  dealt, and photos), then every photo-proofed John that was done, newest
  first, with who did it, when, and On time or Late. At most
  `MOVE_OUT_PHOTOS_MAX` (300) photos, shrunk for print (900 pixels on the
  long side); a line says how many older ones were left out. Letter in the
  US and Canada (by the house's currency), A4 elsewhere. A struck or open
  John isn't listed, and a photo that can't be read is a gap that says so.
- It's kept in the private `move-out-records` bucket (service role only,
  PDFs only, 50 MB) at `<user id>/<id>.pdf`, served through `/files/see`
  with a link that works for an hour. The tick removes records after a
  day; deleting your account removes yours at once.

## What happens without the Pass

- The Stake: settled Johns forfeit nothing (the engine's `settleDue`).
  Months already counted still close.
- Perks: streaks still count, but closing a week earns no immunity or swap
  tokens (the engine's `closeWeeks`).
- House shows a row to the Pass page in place of the month card and the
  Table.
- Nothing is ever deleted. Buying the Pass again brings everything back.

- Photo receipts: no John asks for a photo, and none can be added. A photo
  John ticks like any other (`mark_done`, `roll_call`, `cover_john` and
  `board_tick` ask for a photo only while `house_has_pass`); the app hides
  the photo buttons (`WeekBoard.photos`), and the executor refuses
  `proof_upload` and a tick with a photo (`pass_required`). Answering a
  question on your tick with a photo goes too; the house just votes.
- History: the last four weeks (`house_history` reads older moves only with
  the Pass), and the end of the list goes to the Pass page.
- Move-out record: Moving out shows the Pass's locked row in its place, and
  the executor refuses `move_out_record` (`pass_required`).
- The monthly report: none is sent. Settings' Monthly report row has a
  lock, says it comes with the Pass and opens the Pass page.

## Where the Pass is offered

The money model research (10 Dec 2026,
https://claude.ai/artifact/CgaQ2VR7Z8kDvPJTxYU4uw) found that people buy
when they meet what the Pass would have given them, in place, rather than
from a list. Glyn picked the "Tuned House Pass" (same price, the free month,
no caps on free) with three new extras, all built: the monthly report,
Split the Pass and the move-out record. The places the Pass is offered
today:

- House's Free and House Pass card, and its row to the Pass page.
- A locked extra's own row, where the extra would be, with a lock: the
  Table on House ("Standings and perks comes with the House Pass"; in a
  house of housemates its link says "See the House Pass: about £0.62 each a
  month if split 4 ways") and the
  Monthly report on Settings ("Comes with the House Pass"). Each opens the
  Pass page.
- The Pass page, before buying, in a house of housemates: what each would
  pay if the buyer splits it (Split the Pass).
- Moving out, once you've set your moving-out day: the move-out record's
  own section, the offer the research named for that moment. Without the
  Pass it's the locked row ("Your move-out record comes with the House
  Pass"), its link the same as the Table's.

The research's other four moments, for later (each a new prompt, so Glyn
picks how it looks first, principle 5): the free month ending, a tick
questioned (where a photo would have settled it), History's fifth week
back, and Ask Jonz running low. The fifth, a moving-out date being set, is
the move-out record's section on Moving out.

## Still to build

1. Store purchases: RevenueCat (`react-native-purchases`, a development
   build), one RevenueCat customer per house (`house_<id>`), Restore
   purchases.
2. A RevenueCat webhook to `apps/api` that writes the three columns for
   store purchases, and a refresh on open so a missed webhook heals itself.
   RevenueCat can import the web's Stripe subscriptions then.

## Edge cases

- The buyer leaves: the Pass goes with them (see Moving out).
- An unknown plan, or a paid plan with no end, reads as ended.
- Days left count a part day as a day; the renewal day is in the house's
  time zone.

## Platforms

The same on iOS, Android and web. Buying differs per platform (the stores on
phones, Stripe on the web) and waits for the store release.

## Done when

- [x] A new house starts a 30-day free month; houses from before the lock have it free for good.
- [x] Nobody but the service role can write the Pass.
- [x] House shows the Pass row and page on every platform.
- [x] With the switch on, a house without the Pass forfeits nothing and earns no perks.
- [x] Buying works on the web (Stripe), behind `EXPO_PUBLIC_PASS_CHECKOUT`.
- [ ] Buying works on iOS and Android.
- [x] The buyer can split the Pass's cost with the house in the month's money (off to start).
- [x] Stripe's webhook endpoints send `invoice.paid` (live, sandbox and staging; Glyn, 10 December 2026), so payments are kept.
- [x] Someone moving out can get their move-out record as a PDF with the Pass.
