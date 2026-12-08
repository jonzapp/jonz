# Claims: I did this, on someone else's John

## What it does

Anyone who shares a John can say they did it, even when it was dealt to someone else: **I did this** (alone) or **Done with help** (they pick who helped, the holder too). The points go to whoever did it. The holder isn't blamed and the John counts as excused for their streak. This works until the John can be covered (its cover grace, 3 hours after it's due by default). After that it's a cover, as today, and the holder misses it.

Nobody may claim once they're two weeks of an even share ahead of the people at home (the cap). The claimer can take a claim back as they'd take back a cover. Housemates can question it as they question any tick, and admins fix a result as today.

Glyn picked this package on 7 December 2026 ("This looks great"). The fairness lab (`docs/specs/fairness-lab.md`, `packages/core/src/steady-claims.ts`) showed claims stay fair only with the cap: with no cap, an early riser ends 68 points ahead at worst 1 in 20 houses and the deal can't pay it back.

Part 2 of the build changed the database and the engine. Part 3 puts it on the John sheet: the buttons, the cap's sentence and the John's History. Part 4 is the "Not dealt that week" fold and doing a John as its next turn, early if none is dealt yet. Part 5 has a Wall post about a John open its sheet whatever its week (the Wall's scene `opens`, from the Track record's rows), so a claim or a tick on last week's John is changed where its post leads. An earlier week's John's sheet is built on its own week's board (its "Dealt to" day, a shared John's places), with the record's photo, claim and early marks. The record doesn't carry how each John was dealt (it would about double it), so that John's Why? reads it for the one John when the sheet opens (`deal_why(p_assignment)`, `weeks:read`, `GET /v1/assignments/{assignmentId}/why`), with an outline while it reads. Admins changing anyone's entry come after.

## Inputs and outputs

- `claim_john(p_assignment, p_crew, p_photo_path)`: `p_crew` defaults to you alone. Every person in it must be in the house and share the John, and you must be in it. Returns how many did it.
- With its holder in `p_crew`, it isn't a claim: it's the holder's own John done with help, written as their own Done with help writes it (a `done` or `late` tick, the crew split evenly, the holder not a helper). The window and the cap don't apply, and the holder or whoever said so can take it back, as with any tick. This is the approved "Done with help" picture, where the holder is ticked as having helped.
- Taking a claim back is the same move as taking back a cover: `undo_cover`, or Undo on its Wall post (`undo_action`). No new function.
- `claim_room(p_house)`: points you may still claim this week, or null when no week is on. Part 3's sheet uses it to say you're well ahead instead of offering the button.
- `house_record` gains each John's `claimed`, `photo_path`, `john_id` and `group_name`, so the Track record can open a John's sheet with its history.

Refusals, as errors the app already turns into words: `not_in_house` (not your house, or you don't share the John), `tick_it_yourself` (your own John), `cannot_claim` (done together, or on call), `not_in_crew`, `already_done`, `already_settled`, `cover_open` (cover it instead), `week_closed`, `claim_cap`, `photo_required`, `photo_path`.

## The cap

Room this week = 2 × (the week's dealt points ÷ the people sharing it) − your standing at the week's start − points you've claimed this week. You may claim while room is above 0, even if the John takes you past it (as `claimRoom` in `steady-claims.ts`). Standing is `house_balances` at the week's start.

## Database (`docs/standards/database.md`)

A claim is done in its holder's place, as a cover is, so it reuses `assignments.covered_by` for whoever did it. Every function that credits, checks or undoes a cover then treats a claim the same way, and only blame differs. No new table and no new permission.

- `assignments.claimed boolean not null default false`: done by `covered_by` before its cover opened, so its holder isn't blamed (rules 14, 16). A check, `assignments_claimed_check`, keeps it to a John with `covered_by`. A trigger, `assignments_claim_follows_cover`, clears it whenever `covered_by` is cleared (undo, a question upheld, a reset).
- Word lists (rule 15), with the same word in `packages/core/src/domain.ts`: `assignments.outcome` gains `claimed`. The Wall post is a `covered` event with `data.claimed = true`, so the move is a `cover` in `house_actions` and undoes like one.
- Helpers are `crew_members` rows (`is_helper = true`), split evenly as a roll call splits them. `job_follows` removes them when the claim is taken back.
- `claim_john` and `claim_room` are `security definer` with `search_path = ''` (rule 21). They revoke EXECUTE from `public, anon, authenticated` and grant it back to `authenticated` only. `claim_john` checks `ticks:write_own` inside, `claim_room` checks `weeks:read`, and both join the operation registry (rules 22, 26). `claim_room_in` is server-only.
- `house_balances` and `house_group_balances` credit a John's crew when its crew includes whoever did it (`covered_by`, or else its holder). A John with a crew counts only through its crew.
- `recount_streaks` counts `claimed` as excused, and `undo_reset` restores `claimed` with the rest of the row.
- One migration, `20270128090000_claims.sql`, sorted after `20270127090000` (rule 23). Tests use a pretend clock (rule 25).

## The engine

- `settleOutcome` and `liveStatus`: a John covered with `claimed` set settles as `claimed` once it stands (the dispute window, or a parent's OK).
- `claimed` has no forfeit, earns its full points, and counts as excused in `isCleanWeek`.
- The standings table, the shared rule in `crew.ts` and the record credit whoever did it. On the holder's record it is a "Doesn't count" week, "{name} did it in time".
- Words: the status is "Done by someone else"; the Wall says "Megan did Tom's Bins"; the holder is told "Bins was done for you" with why it doesn't count against them.
- A question's voters leave out the claimer and the holder, as for a cover.

## The John sheet (part 3)

On a housemate's open John, before its cover opens, the sheet says whose it is, then (`claimOffer` in `packages/core/src/john-sheet.ts`):

- "Did it for Sam? Say so and its 2 pts are yours. Sam isn’t blamed.", amber **I did this** (with a photo, for a photo John) and **Done with help**.
- Done with help opens the roll call, "Who did it?": you first and locked, the holder ticked as having helped, "Add someone who helped" (only whoever shares a group's John), the split, Mark done and Cancel. Left ticked, the holder's own John is done with help; unticked, the holder "Didn’t help, and isn’t blamed" and it's a claim.
- Once `claim_room` says 0 or less: "You’re well ahead of the house, so leave this one for Sam. You can do other people’s Johns again once you’re back within two weeks of everyone." `claim_room` is read only when the sheet could offer a claim; until it's read, the buttons show and the database decides.
- Nothing on your own John, one done together, a flag, a group's John you don't share, or one already done. After the grace, the cover as before.
- Claimed and being checked: "You ticked this at 18:12, questions close tomorrow 18:12" and Undo (`undo_cover`) for whoever did it; its holder reads "Sam did this for you, so you’re not blamed. The rest of the house checks it, not you." "Who did it" marks the others as having helped, not whoever said so.
- History, on every John once anything has happened to it (`johnHistory`): each move about it from `house_history`, newest first, said as the Wall says it ("You did Sam’s Bins out"; a cover before its cover opened is a claim), one taken back marked "undone", then "Dealt to Sam" on the day its week began (who the deal gave it to, before any swap).

## A John nobody was dealt (part 4)

Glyn's rule (7 December 2026): saying you did a John nobody was dealt in a week counts as that John's **next turn** after that week.

- Its next turn is a housemate's, still open or missed: it becomes a claim on that turn (`covered_by` you, `claimed`), so the points are yours and its holder isn't blamed, even after its cover opened. A missed one loses its forfeit and its "missed" post, and settles as `claimed`. Refused with `month_shared` once that forfeit is in a closed month.
- Its next turn is done (or covered, let off, settled any way but missed): it can't count, `not_needed`, "the house only needed it once".
- Its next turn is yours: tick it there, `tick_it_yourself`.
- No turn dealt since: it's **done early**, a new assignment in this week (`done_early`), yours and done at once, its share added to `week_shares` (and `week_group_shares`) as a flag's is. The next deal that would hand the John out counts it as that turn instead (`spent_on`, its week's first day) and deals it no more that week; `steadyDeal` learns this as `early`, a count per John, and lists what it counted in `spent`. An early turn can be taken back (its post's Undo, or the sheet's) until a deal has counted it.

`claim_next_turn(p_john, p_week, p_crew, p_photo_path)` does all of this. It returns the turn done. It's for a John on the list before the week ended, done by one (not on call or done together), in a week that wasn't skipped, by people who lived here by then and share it; never for a week the John was dealt in (`already_dealt`). Only while a week is on (`no_week_on`). The cap counts these claims and early turns as it counts other claims. A photo goes in the John's own folder (`<house>/<john>/<file>`), and `can_upload_proof` now lets anyone in the house put a photo with a housemate's open John too (part 3's claims before the cover opened couldn't).

On the Track record, with nobody picked, each week you lived here ends with a fold, "Not dealt that week (2)" ("this week" for this one), of the Johns nobody was dealt that you could have done. Each opens the John sheet: "Nobody was dealt it in 23–29 Nov", what saying so counts as (`nextTurnOffer` in `packages/core/src/undealt.ts`), and amber I did this with Done with help, as on a housemate's John. Said, the sheet moves on to the turn it counted as, with Undo in a toast.

- "Did it that week? It counts as its next turn, Sam’s on Wed 2 Dec, which was missed. Its 2 pts are yours, and Sam isn’t blamed for it." (or "…Sam needn’t do it." while it's open)
- "Did it that week? It counts as its next turn, so the next deal leaves it out. Its 2 pts are yours."
- "Its next turn, on Wed 2 Dec, was already done, so this can’t count: the house only needed it once."
- Past the cap, the cap's sentence; before you lived here, "You didn’t live here that week."

A turn done early was dealt to nobody, so its sheet says so: its History is its moves alone (no "Dealt to" line), and Why? says "Nobody was dealt it, so doing it early counted as its next turn, and the next deal leaves it out." (`john.why.early`; the board reads `done_early` from `house_today`).

## Changing who did it (last part)

Glyn's rules (7 December 2026): your own entry can change while it's being checked, and when it was done never changes; anyone adds themselves to a housemate's John they helped with, and anyone on it adds the others; admins change anyone's entry until the month's money is split; every change is on the John's History and the Wall; Dispute stays as it is. Glyn picked look A for all three. On 8 December he widened the admins' part: an admin changes any John, its month's money split or not, the difference owed at once, as Splitwise does with an old expense.

- `change_crew(p_assignment, p_crew)`, a member's, while a tick is being checked (done, not settled, not questioned; `not_done`, `already_settled`, `disputed`). `p_crew` is everyone on it, whoever did it first. Whoever did it (its ticker, each holder a roll call ticked, or its claimer) stays on it (`doer_stays`: taking them off is Undo) and changes anyone else; a helper adds others and takes only themselves off; anyone else adds only themselves (`only_yourself`). A Together John keeps the places its roll call left: only helpers change, and a holder it left off disputes instead (`holders_stay`). Points split evenly between everyone on it (`write_crew`), done by one alone again keeps no crew rows. Posts a `crew` event (`how`: joined, left, added, removed or changed; `added`, `removed`, `crew`, `for` whoever did it) and a `crew` action holding the rows before, undone by whoever made it while the tick is checked, and by an admin until the month's money is split, as long as no later change stands.
- The API (`change_crew` on /v1, `PATCH /v1/assignments/{assignmentId}/crew`) tells whoever it adds what they earn, whoever it takes off, and, when someone adds or takes off only themselves, whoever did it.
- An admin's: `reset_house` kind `crew` (`admin_reset`, then `reset_crew`), any John someone did that isn't theirs, its month's money split or not (Glyn, 8 December 2026; once split, the money that moves goes into that month as a correction, docs/specs/admin-resets.md, "Money"). Its preview is each person's points, and the holder's forfeit when it changes; it tells everyone on it before or after, and the holder. With the holder ticked it stays theirs, done with help. Without them, whoever's first did it: before its cover opened a claim (`claimed`, nobody blamed), after it a cover (the holder's miss and its forfeit, paid to whoever did it). Undo from its post puts the John, its forfeit and its crew back.
- The John sheet (`crew-change.tsx`, `crewEditOf` and `crewForm` in `packages/core/src/crew-change.ts`): Change who did it beside Undo on yours (or on one you helped with), I helped beside Dispute on a housemate's, and for admins Change who did it under Fix the result. Each opens the roll call's "Who did it?" in the sheet's place, as it stands: "4 pts, split between whoever did it. When it was done stays as it is." (or "Did you help Sam? …"), each person ticked or not with what they are (Did it, Helped, and for an admin taking off a holder, "Didn’t help, and isn’t blamed" or "Counts as a miss for Sam"), Add someone who helped where it's offered, the split, then Save or I helped, or for an admin the reset's numbers (Balances, and the Stake if money moves), who is told and the hazard button.
- The Wall and History say it the same way (`crewChangeLine`): "Jo helped with Sam’s Bins", "Jo came off Sam’s Bins", "Sam added Jo and you to Bins", "Sam took Jo off Bins", "Sam changed who helped with Bins", with "Done by Sam and Jo" under the post; an admin's reads "Alex changed who did Sam’s Bins".

## Edge cases

- Two housemates claim the same John at once: the row is locked, so the second gets `already_done`.
- The holder ticks it after a claim: `already_done`.
- A claim on a group's John: only the group may claim it, and helpers must be in the group.
- A kid's claim waits for a parent's OK, like their own tick.
- Claims count for the claimer's pool: a group's John for the group, the rest of the house's for the rest.

## Platforms

The same on every platform: the John sheet is one component for the phone apps and the web, a sheet on a phone and a dialog on a laptop.

## Done when

- [x] Database tests (pretend clock): a claim, a claim with help, each refusal, the cap, undo, settle, balances and the streak (`apps/api/tests/db/claims.test.ts`).
- [x] Engine tests for the `claimed` outcome, points, streak, record, words and the Wall.
- [x] `npm run db:standards`, `npm run code:standards`, the registry and the OpenAPI diff pass.
- [x] Part 3: core tests for the offer, the cap and the History (`today.test.ts`), the sheet's tests (`john-sheet.test.tsx`), and the e2e claim, undo and Done with help from the board (`client-week.spec.ts`).
- [x] Part 4: database tests (`claims-next-turn.test.ts`), the deal skipping a John done early (`steady-deal.test.ts`), core tests for the fold and the sheet (`undealt.test.ts`), the sheet's tests (`undealt.test.tsx`, `record.test.tsx`) and the e2e from the Track record (`client-record.spec.ts`).
