"use client";

import type { Currency } from "@app/core";
import { useSyncExternalStore, type ReactNode } from "react";

// Pricing's currency pills switch the prices in place, as the Housemates /
// Family switch does: no new page, no jump to the top. A visit opens in the
// money proxy.ts picked for it; a pick lasts the visit and goes into the
// address (?in=usd), so a copied link opens in it.

let picked: Currency | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function choose(currency: Currency, slug: string): void {
  picked = currency;
  window.history.replaceState(null, "", `?in=${slug}`);
  for (const listener of listeners) listener();
}

function useMoney(first: Currency): Currency {
  return useSyncExternalStore(
    subscribe,
    () => picked ?? first,
    () => first,
  );
}

/** The currencies as pills, the one shown amber. */
export function MoneySwitch({ label, choices, first }: { label: string; choices: { code: Currency; label: string; slug: string }[]; first: Currency }) {
  const money = useMoney(first);
  return (
    <div className="money" role="group" aria-label={label}>
      <span className="muted" aria-hidden>
        {label}
      </span>
      {choices.map((choice) => (
        <button key={choice.code} type="button" className={choice.code === money ? "on" : ""} aria-pressed={choice.code === money} onClick={() => choose(choice.code, choice.slug)}>
          {choice.label}
        </button>
      ))}
    </div>
  );
}

/** Whichever of the four is in the money picked. */
export function ForMoney({ first, by }: { first: Currency; by: Record<Currency, ReactNode> }) {
  return by[useMoney(first)];
}
