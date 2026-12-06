# Fairness lab

## What it does

Tests fair shares the way a house lives them: thousands of made-up houses, each played week by week for years with the real deal code, under each rule for doing a John that isn't yours. It answers whether the deal still pays everyone back when people do each other's Johns, do extra ones, or try to game it.

It's a test tool, not a feature: nothing in the app changes. The rules it compares are candidates for "anyone can say they did a John" (Glyn, 6 Dec 2026).

## How it works

Built on the week-by-week simulator (`steadyRun`, docs/specs/steady-weeks.md) and its 17 weekly checks.

- **Claims, helpers and extras** (`src/steady-claims.ts`). A claim moves a dealt John's points to whoever did it, without blaming its holder. A helper takes half. An extra is a John done when the deal didn't hand it out. `RunOptions.claims` says what counts:
  - `own`: only your own Johns (today). Claims and extras of Johns not waiting are refused.
  - `dealt`: anyone may do a John dealt this week, or one left waiting.
  - `next turn`: as `dealt`, and a John not due yet may be done early. It counts as that John's next turn, which is then not dealt.
  - `on top`: as `dealt`, and a John not due may be done on top of its normal turns.
  - `RunOptions.claimCap`: with a cap of N, nobody may claim or do an extra once they're N weeks of an even share ahead of the people at home.
- **Houses** (`src/fairness-lab.ts`, `labHouse(seed, weeks)`). 2 to 8 people, 4 to 14 Johns worth 1 to 5 points on the real schedules, some done together, some for a group, sometimes an on-call John. Smart (budget 0 to 6) or Classic. Time away, people joining and leaving, make-up rates. The same seed always gives the same house and the same lives.
- **Habits.** Each person is one of: steady (does what's dealt), keen (does an extra John most weeks), early (claims someone else's smallest John most weeks), pair (two who help each other), slack (misses or is covered about a third of weeks).
- **Measures** (`src/fairness-measure.ts`). From week 13, among people home who've lived there 12 weeks: the gap between the most-ahead and most-behind person, in the house's biggest John (typical week, and the worst 1 in 20). Each person's work over their share, and where they end. Work done in all, against today. Any weekly check that failed.

## Running it

- `npm test` runs a sample: 30 houses for 3 years, today against claims of dealt Johns with a cap of 2. It fails if a check breaks, if the typical gap grows by half a big John, or if anyone but slack people ends outside 0.9 to 1.1 of their share.
- `npm run lab -w @app/core` runs 5,000 houses for 10 years under every rule, one process per CPU, and writes `report.json` (by deal: Smart with a budget, Smart with no limit, Classic). `--houses`, `--years` and `--out` change it.
- `npm run breaks -w @app/core` includes breaks for claims, helpers and extras (claim-to-holder, help-whole, own-claims, claim-no-cap, extra-unshared, waiting-stays, next-turn-dealt).

## Edge cases

- A claim of a John that's missed, covered, done together or on call is refused. A claim of your own John is a plain tick.
- A claim and a helper on the same John: the claimer and the helper split it.
- An extra of a John someone holds this week is refused (it's a claim).
- A house where nobody is home for a week skips it, as today.

## Done when

- [x] The simulator settles claims, helpers and extras under each rule, and every weekly check holds.
- [x] The sample runs in CI; the full run writes a report.
- [x] Each new rule has a break the tests catch.
