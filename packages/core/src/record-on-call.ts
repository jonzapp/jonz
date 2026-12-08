import type { RecordInput, RecordJohn } from "./record";

/**
 * On-call Johns on the Track record (Glyn, 8 Dec 2026: "In call johns don't
 * show up here", "We should be able to add those as a quantity", "Because
 * multiple can happen in a week"): one row a week for each on-call John,
 * saying who was on call and how many times it was done, with that week's
 * turns at it (its flags) gathered under it rather than a row each.
 */
export interface OnCallWeek {
  johnId: string;
  name: string;
  /** Whoever was on call that week. */
  holderId: string;
  /** The week's turns at it, earliest flagged first. */
  flags: RecordJohn[];
  /** How many of them were done, by anyone. */
  done: number;
}

/**
 * Whether a John is a turn at an on-call John, which its week's on-call row
 * stands for. Never, in an answer from before the record said who was on
 * call: those turns stay rows of their own, as they were.
 */
export function isOnCallTurn(input: Pick<RecordInput, "onCall">, john: Pick<RecordJohn, "flagged_at">): boolean {
  return input.onCall !== undefined && Boolean(john.flagged_at);
}

/** Each on-call John's row for a week, by name. */
export function onCallWeeks(input: Pick<RecordInput, "onCall" | "johns">, weekId: string): OnCallWeek[] {
  return (input.onCall ?? [])
    .filter((pick) => pick.week_id === weekId)
    .map((pick) => {
      const flags = input.johns
        .filter((j) => j.week_id === weekId && j.john_id === pick.john_id && j.flagged_at)
        .sort((a, b) => a.flagged_at!.localeCompare(b.flagged_at!));
      return { johnId: pick.john_id, name: pick.name, holderId: pick.user_id, flags, done: flags.filter((f) => f.done_at !== null).length };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
