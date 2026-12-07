# Claims: I did this, on someone else's John

## What it does

Anyone who shares a John can say they did it, even when it was dealt to someone else: **I did this** (alone) or **Done with help** (they pick who helped, the holder too). The points go to whoever did it. The holder isn't blamed and the John counts as excused for their streak. This works until the John can be covered (its cover grace, 3 hours after it's due by default). After that it's a cover, as today, and the holder misses it.

Nobody may claim once they're two weeks of an even share ahead of the people at home (the cap). The claimer can take a claim back as they'd take back a cover. Housemates can question it as they question any tick, and admins fix a result as today.

Glyn picked this package on 7 December 2026 ("This looks great"). The fairness lab (`docs/specs/fairness-lab.md`, `packages/core/src/steady-claims.ts`) showed claims stay fair only with the cap: with no cap, an early riser ends 68 points ahead at worst 1 in 20 houses and the deal can't pay it back.

This is part 2 of the build. It changes the database and the engine only. The John sheet's buttons, its history and the "Not dealt that week" fold are part 3. Doing a John early as its next turn, and admins changing anyone's entry, come after.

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
- Helpers are `crew_members` rows (`helper = true`), split evenly as a roll call splits them. `job_follows` removes them when the claim is taken back.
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

## Edge cases

- Two housemates claim the same John at once: the row is locked, so the second gets `already_done`.
- The holder ticks it after a claim: `already_done`.
- A claim on a group's John: only the group may claim it, and helpers must be in the group.
- A kid's claim waits for a parent's OK, like their own tick.
- Claims count for the claimer's pool: a group's John for the group, the rest of the house's for the rest.

## Platforms

The same on every platform: this part has no screen.

## Done when

- [x] Database tests (pretend clock): a claim, a claim with help, each refusal, the cap, undo, settle, balances and the streak (`apps/api/tests/db/claims.test.ts`).
- [x] Engine tests for the `claimed` outcome, points, streak, record, words and the Wall.
- [x] `npm run db:standards`, `npm run code:standards`, the registry and the OpenAPI diff pass.
