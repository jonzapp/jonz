"use client";

import { DOOR_KIND_KEY, kindParam, type HouseKind } from "@app/core";
import { useSyncExternalStore, type ReactNode } from "react";

// The front door's Housemates / Family switch. The choice is kept on this
// device under the same key as the app's (DOOR_KIND_KEY), so Start a house
// opens with the side last picked. The page is drawn for housemates first,
// as search engines read it; a device that picked Family turns to it as the
// page starts.

let picked: HouseKind | null = null;
const listeners = new Set<() => void>();

function current(): HouseKind {
  if (picked) return picked;
  try {
    return kindParam(window.localStorage.getItem(DOOR_KIND_KEY)) ?? "housemates";
  } catch {
    // Storage switched off (a private window): the door shows housemates.
    return "housemates";
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function choose(kind: HouseKind): void {
  picked = kind;
  try {
    window.localStorage.setItem(DOOR_KIND_KEY, kind);
  } catch {
    // Nothing to do: remembering it is a convenience.
  }
  for (const listener of listeners) listener();
}

function useDoorKind(): HouseKind {
  return useSyncExternalStore(subscribe, current, () => "housemates");
}

/** The switch: two choices side by side, the picked one amber. */
export function KindSwitch({ label, kinds }: { label: string; kinds: { kind: HouseKind; label: string }[] }) {
  const kind = useDoorKind();
  return (
    <div className="kind" role="group" aria-label={label}>
      {kinds.map((choice) => (
        <button key={choice.kind} type="button" className={choice.kind === kind ? "on" : ""} aria-pressed={choice.kind === kind} onClick={() => choose(choice.kind)}>
          {choice.label}
        </button>
      ))}
    </div>
  );
}

/** Whichever of two things is for the side picked. */
export function ForKind({ housemates, family }: { housemates: ReactNode; family: ReactNode }) {
  return useDoorKind() === "family" ? family : housemates;
}
