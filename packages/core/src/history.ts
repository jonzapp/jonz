import type { Currency } from "./domain";
import { dateRange } from "./format";
import { formatMoney } from "./money";
import { resetWhat } from "./resets";
import { nameList, whomOf, whoseOf } from "./word-keys";
import type { Words } from "./words-for";

// Undo: the moves people made in the house (house_history), each saying
// who may still undo it (`reach`), found for the sheet of its Wall post or
// its John. The database decides who may undo what and until when; this only says it.

/** The moves that can be undone, as house_actions.kind names them. */
export const ACTION_KINDS = [
  "tick",
  "cover",
  "flag",
  "swap",
  "immunity",
  "dispute",
  "vote",
  "payment",
  "away",
  "role",
  "remove",
  "reset",
  "crew",
] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

/** Who can undo it now: whoever did it, an admin, or nobody. */
export type UndoReach = "own" | "admin" | null;

/** A row of house_history, as read. */
export interface ActionRow {
  id: string;
  kind: string;
  done_by: string | null;
  subject_user_id: string | null;
  assignment_id: string | null;
  target_id: string | null;
  data: unknown;
  created_at: string;
  undone_at: string | null;
  undone_by: string | null;
  reach: string | null;
}

export interface HistoryItem {
  id: string;
  kind: ActionKind;
  actor: string | null;
  subject: string | null;
  assignmentId: string | null;
  targetId: string | null;
  data: Record<string, unknown>;
  at: Date;
  undoneAt: Date | null;
  undoneBy: string | null;
  reach: UndoReach;
}

/** Rows into items. A kind this app doesn't know yet is left out rather than drawn wrong. */
export function historyItems(rows: readonly ActionRow[]): HistoryItem[] {
  return rows.flatMap((r) => {
    if (!(ACTION_KINDS as readonly string[]).includes(r.kind)) return [];
    return [
      {
        id: r.id,
        kind: r.kind as ActionKind,
        actor: r.done_by,
        subject: r.subject_user_id,
        assignmentId: r.assignment_id,
        targetId: r.target_id,
        data: (r.data ?? {}) as Record<string, unknown>,
        at: new Date(r.created_at),
        undoneAt: r.undone_at ? new Date(r.undone_at) : null,
        undoneBy: r.undone_by,
        reach: r.reach === "own" || r.reach === "admin" ? r.reach : null,
      },
    ];
  });
}

/** The moves that can still be undone by whoever reads them: not undone yet, and within reach. */
export function undoable(items: readonly HistoryItem[]): HistoryItem[] {
  return items.filter((i) => i.reach !== null && i.undoneAt === null);
}

/** What a Wall post needs to find its move: as the Wall reads an event. */
export interface PostOfMove {
  id: string;
  kind: string;
  userId: string | null;
  assignmentId: string | null;
  data: Record<string, unknown>;
  createdAt: Date;
}

/**
 * The move a Wall post records, if it can still be undone: what its sheet
 * offers Undo for, now History is gone. Most moves name their post
 * (`data.event`); a flag is found by its John, time away by the booking,
 * and someone removed by their "moved out" post at the same moment.
 */
export function undoForPost(post: PostOfMove, items: readonly HistoryItem[]): HistoryItem | null {
  const open = undoable(items);
  const named = open.find((i) => i.data.event === post.id);
  if (named) return named;
  switch (post.kind) {
    case "flagged":
      return open.find((i) => i.kind === "flag" && post.assignmentId !== null && i.assignmentId === post.assignmentId) ?? null;
    case "away":
      return open.find((i) => i.kind === "away" && post.data.away != null && i.targetId === post.data.away) ?? null;
    case "moved_out":
      return open.find((i) => i.kind === "remove" && i.subject === post.userId && Math.abs(i.at.getTime() - post.createdAt.getTime()) <= 60_000) ?? null;
    default:
      return null;
  }
}

/**
 * The moves about one John that can still be undone, newest first: its
 * tick or cover, a flag, a swap either way, a skip, a dispute, a vote, or
 * an admin's fix of its result. The John sheet offers Undo for each.
 */
export function undoableOn(assignmentId: string, items: readonly HistoryItem[]): HistoryItem[] {
  return undoable(items).filter((i) => i.assignmentId === assignmentId || (i.kind === "swap" && i.targetId === assignmentId));
}

/** How a move's line names people: "You" for the reader, as the Wall does; and the house's money. */
export interface LineNames {
  nameOf: (userId: string | null) => string;
  currency: Currency;
  words: Words;
}

/**
 * What a move was, in words, for its Undo, the John's History and the
 * Wall's "undone" line: said by whoever made it (`actor`) about whoever's
 * it was (`subject`).
 */
export function actionLine(
  item: Pick<HistoryItem, "kind" | "data" | "actor" | "subject">,
  { nameOf, currency, words }: LineNames,
): string {
  const { kind, data } = item;
  const who = nameOf(item.actor);
  const subject = nameOf(item.subject);
  const john = String(data.name ?? words("wall.feed.aJohn"));
  // "You" starts a sentence; anywhere else it's "you", "your".
  const whose = whoseOf(subject, words);
  const whom = whomOf(subject, words);
  switch (kind) {
    case "tick":
      return words("wall.history.line.tick", { who, john, late: Boolean(data.late) });
    case "cover":
    case "dispute":
      return words(`wall.history.line.${kind}`, { who, whose, john });
    case "flag":
    case "immunity":
      return words(`wall.history.line.${kind}`, { who, john });
    case "swap":
      return words("wall.history.line.swap", { who, gave: String(data.gave ?? words("wall.feed.aJohn")), whose, john });
    case "vote":
      return words("wall.history.line.vote", { who, uphold: Boolean(data.upholds), whose, john });
    case "payment":
      // Said by whoever was paid, or, to someone who moved out, by whoever paid (sent).
      return words("wall.history.line.payment", { who, amount: formatMoney(Number(data.amount ?? 0), currency, words), whom, sent: Boolean(data.sent) });
    case "away":
      return words("wall.history.line.away", { who, range: dateRange(String(data.starts_on), String(data.ends_on), words) });
    case "role":
      return words("wall.history.line.role", { who, whom, to: data.to === "admin" ? "admin" : "member" });
    case "remove":
      return words("wall.history.line.remove", { who, whom });
    case "reset":
      return words("wall.history.line.reset", { who, what: resetWhat(data, subject, words) });
    case "crew":
      return crewChangeLine(data, { who, whose, john, names: (key) => nameList(words, idsIn(data[key]).map((id) => whomOf(nameOf(id), words))) }, words);
  }
}

/** What a change to who did a John (change_crew) says, from its words: who made it, whose John, and whom it added or took off. */
export interface CrewTelling {
  who: string;
  whose: string;
  john: string;
  /** The people a key of the change names, as one phrase: "Jo and you". */
  names: (key: "added" | "removed" | "crew") => string;
}

/**
 * A change to who did a John, as History and the Wall both say it:
 * someone said they helped, came off it, added or took others off, or
 * changed both at once (`data.how`).
 */
export function crewChangeLine(data: Record<string, unknown>, t: CrewTelling, words: Words): string {
  const said = { who: t.who, you: t.who === words("wall.feed.you"), whose: t.whose, john: t.john };
  switch (data.how) {
    case "joined":
      return words("wall.feed.crewJoined", said);
    case "left":
      return words("wall.feed.crewLeft", said);
    case "added":
      return words("wall.feed.crewAdded", { ...said, names: t.names("added") });
    case "removed":
      return words("wall.feed.crewRemoved", { ...said, names: t.names("removed") });
    default:
      return words("wall.feed.crewChanged", said);
  }
}

/** The ids a move's data lists under one key ("added": ["…"]); none when it lists none. */
export function idsIn(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** What was undone, as the Wall says it to whoever's move it was: "your tick on Bins". */
export function undoneWhat(kind: string, name: string | null, words: Words): string {
  const john = name ?? words("wall.feed.aJohn");
  return (UNDONE_KINDS as readonly string[]).includes(kind) ? words(`wall.history.undoneWhat.${kind as (typeof UNDONE_KINDS)[number]}`, { john }) : words("wall.history.undoneWhat.other");
}

const UNDONE_KINDS = ["tick", "cover", "flag", "swap", "immunity", "dispute", "vote", "payment", "away", "role", "remove", "reset", "crew"] as const;
