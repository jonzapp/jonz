import { expect } from "vitest";

import { adminClient } from "./clients";

/**
 * The side-by-side check (ledger_check, docs/specs/one-ledger.md): the
 * ledger, worked out from what happened, agrees with today's sums for a
 * house (everyone's points as house_balances adds them up, and every
 * month's stored money), as at each day given.
 */
export async function expectLedgerAgrees(houseId: string, days: readonly string[] = ["2099-01-01"]) {
  for (const day of days) {
    const { data, error } = await adminClient().rpc("ledger_check", { p_house: houseId, p_before: day });
    expect(error).toBeNull();
    expect(data, `the ledger as at ${day}`).toEqual([]);
  }
}
