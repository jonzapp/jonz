# Standings against the house average

## What it does

Makes a standing something people can read, and lets someone who moves in start level (the game logic review of 29 November 2026, finding 8).

A missed John is in everyone's share and in nobody's work done. So "work done less share" drifts below zero for the whole house, and over a year a house where everyone does nearly everything all read about 19 points behind. Someone who then moved in started at 0, looked far ahead of them, and Smart dealt them about a third of what the others got for two months.

- **A standing is set against the average of the people at home.** It is where someone started, plus their work done, less their share, less that average. Below zero is behind the others, above is ahead, and the standings of the people at home add up to zero. The deal has always gone by the difference between people, so nobody's deal changes because of this.
- **Someone who moves in starts level.** At their first deal they are given the average as their start (`members.start_balance`), so they stand level with the people at home from then, and are dealt like everyone else. Until that deal they read level.
- **The words say "the average"**: "3 points behind the average", "Level with the average", and the fair shares key reads "Against the average of everyone at home".

## Inputs and outputs

- `members.start_balance`: where someone started. 0 for everyone who lived in a house before this, empty for someone who joins until their first deal.
- `house_balances(p_house, p_before)` returns `start_balance` and `standing` beside `owed` and `credited`. The average is over the members home at least a day of the week that starts on `p_before` (not away, not moved out) who have a start; everyone with a start when nobody is home. `standing` is 0 while the start is empty, and null for someone who has left. Members are on it only for someone who can read the house's weeks, and only once the house has a week. `house_month`'s totals carry both.
- `level_newcomers(p_house, p_before, p_users)`: the clock's, called by the deal (`levelNewcomers` in `deal-week.ts`) just before it reads balances. For each of those people with no start yet: the average less their own work done and share so far.
- Core `deal.ts`: `recentBalances` reads `standing` when the database gives one (work done less share from an older database), and `levelStart` is the same sum for the pretend houses (`steady-run.ts`).
- The app, Ask Jonz and the MCP tools all read the database's standing, so they agree.

## Edge cases

- **Someone away that week** is left out of the average and still reads against it, as the deal compares only the people at home (finding 3).
- **Two people move in at once**: both start at the same average, which leaves it where it was.
- **Someone who left and comes back** starts level again: their old Johns are still counted, and their new start takes them off.
- **Someone removed by mistake and put back with Undo** gets their start back.
- **Reset history** sets everyone's start to 0, with no history left to stand against.
- **A group's pool** (a John only that group shares) still starts at 0 for someone who joins the group, as before.
- **The Track record's lines** still add up work done less share over the span, so that total can be below zero while the line under it says "Level with the average". The line names the average for that reason.
- **Classic** deals by turns, not by standing, so only the numbers people read change there.

## Platforms

Same everywhere: the sum is the database's.

## Done when

- [x] A house of two that both missed the same John reads level, and standings add up to zero when they differ (tests/db/standings-level.test.ts).
- [x] Someone away that week is left out of the average.
- [x] Someone who moves in reads level before their first deal, is given the average at it, and keeps that start.
- [x] Someone who comes back after leaving is level again; an undone removal brings the start back; Reset history sets everyone to 0.
- [x] In the pretend houses, someone who moves in a year on, into a house that missed a John every other week, is dealt like the others from their first week (packages/core/src/steady-long-run.test.ts).
