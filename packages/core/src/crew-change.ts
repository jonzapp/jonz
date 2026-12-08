import type { BoardItem } from "./board";
import { johnSheetMode } from "./john-sheet";

// Changing who did a John afterwards (docs/specs/claims.md, "Changing who
// did it"): while it's being checked, whoever did it adds or takes off who
// helped, a helper adds others or comes off, and anyone else says they
// helped; an admin changes anyone's, any month (once its money is split,
// the difference goes into that month, owed at once). The
// database decides (change_crew, reset_crew); this says what the John
// sheet's "Who did it?" list offers each of them.

/** Whose change it is: whoever did it, a helper, anyone else in the house, or an admin. */
export type CrewEdit = "own" | "helper" | "join" | "admin";

type CrewItem = Pick<BoardItem, "userId" | "status" | "doneAt" | "coveredBy" | "outcome" | "dispute"> &
  Partial<Pick<BoardItem, "crew" | "absentAt" | "claimed">>;

/**
 * Who did it and can't come off: its ticker, each holder a roll call
 * ticked, or whoever claimed it (every one of a claim's crew is a helper
 * but its claimer).
 */
export function crewDoers(item: CrewItem): string[] {
  if (!item.crew) return [item.coveredBy ?? item.userId];
  return item.crew.people.filter((c) => !c.isHelper || (item.claimed && c.userId === item.coveredBy)).map((c) => c.userId);
}

/** Who did it now: whoever did it first, then whoever helped. */
export function crewNow(item: CrewItem): string[] {
  const doers = crewDoers(item);
  const helpers = (item.crew?.people ?? []).map((c) => c.userId).filter((id) => !doers.includes(id));
  return [...doers, ...helpers];
}

/**
 * What a housemate may change on a John being checked, from where they
 * stand: everything but whoever did it (`own`), others added or
 * themselves off (`helper`), or only themselves on (`join`). Null on a
 * John that isn't done, is settled or is being questioned, and for anyone
 * with a place in it its roll call left off: they dispute it instead.
 */
export function crewEditOf(item: CrewItem, viewerId: string, places: readonly { userId: string }[]): Exclude<CrewEdit, "admin"> | null {
  const mode = johnSheetMode(item, viewerId);
  if ((mode !== "yours-checking" && mode !== "theirs-checking") || !item.doneAt || item.absentAt || item.outcome || item.dispute) return null;
  if (crewDoers(item).includes(viewerId)) return "own";
  if (crewNow(item).includes(viewerId)) return "helper";
  return places.some((p) => p.userId === viewerId) ? null : "join";
}

/** "Change who did it" for an admin: any John someone did, any month, not while a question decides it. */
export function adminCrewEdits(item: CrewItem): boolean {
  return item.doneAt !== null && !item.absentAt && !item.dispute && item.outcome !== "excused";
}

/** The "Who did it?" list for one change: everyone it shows, who's ticked to start, and whose tick can't change. */
export interface CrewForm {
  shown: string[];
  start: string[];
  locked: string[];
  /** It offers "Add someone who helped" from the rest of the house. */
  adds: boolean;
}

/**
 * The list as it stands for `edit`. An admin sees the whole house (but
 * anyone a Together John's roll call left off, who disputes instead) and,
 * on a Together John, can't take a holder off; anyone else sees who did
 * it, and the list adds or takes off what they may change.
 */
export function crewForm(
  item: CrewItem,
  edit: CrewEdit,
  { viewerId, members, places }: { viewerId: string; members: readonly string[]; places: readonly { userId: string; absentAt?: Date | null }[] },
): CrewForm {
  const now = crewNow(item);
  switch (edit) {
    case "own":
      return { shown: now, start: now, locked: crewDoers(item), adds: true };
    case "helper":
      return { shown: now, start: now, locked: now.filter((id) => id !== viewerId), adds: true };
    case "join":
      return { shown: [...now, viewerId], start: [...now, viewerId], locked: now, adds: false };
    case "admin": {
      const leftOff = places.filter((p) => p.absentAt).map((p) => p.userId);
      const holders = places.length > 1 ? places.filter((p) => !p.absentAt).map((p) => p.userId) : [];
      const rest = members.filter((id) => !now.includes(id) && !leftOff.includes(id));
      return { shown: [...now, ...rest], start: now, locked: holders, adds: false };
    }
  }
}

/** Who did it as the list has it now, in the list's order: whoever's first did it. */
export function crewPicked(form: CrewForm, ticked: readonly string[]): string[] {
  const extra = ticked.filter((id) => !form.shown.includes(id));
  return [...form.shown.filter((id) => ticked.includes(id)), ...extra];
}

/** Whether the list says what the John says already. */
export function sameCrew(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}
