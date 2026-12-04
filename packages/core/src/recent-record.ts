import { noWeeksLine, recordRows, startedWeeks, type RecordInput, type TrackRecord } from "./record";
import type { Words } from "./words-for";

/** How many weeks House's History shows. */
export const HISTORY_WEEKS = 8;

/**
 * Everyone's last HISTORY_WEEKS weeks, a bar a week, for House's History:
 * the rows, figures and counts of those weeks only, best on time first.
 */
export function recentRecord(input: RecordInput, words: Words): TrackRecord {
  const weeks = startedWeeks(input.weeks, input.now).slice(-HISTORY_WEEKS);
  const range = weeks.length > 0 ? words("house.history.lastWeeks", { weeks: HISTORY_WEEKS }) : noWeeksLine(input, words);
  return { span: "month", range, weeks, rows: recordRows(input, weeks, "month") };
}
