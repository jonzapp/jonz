import "server-only";

import { rulesOf, weekWindow } from "@app/core";

import { createAdminClient } from "@/lib/supabase/admin";

import type { Caller, Refusal } from "./disputes";
import { permitted } from "./permitted";
import { dealWeek, takeUpWeekStart } from "@/lib/engine/deal-week";
import { loadHouse } from "@/lib/engine/shared";

/**
 * Hand out this week's Johns. The first time, it starts the house off;
 * after that it re-deals the week, which deal_week only allows while nothing
 * in it has been ticked (someone new moved in, a John was added). deal_week
 * is the engine's, so who may ask is checked here, through the caller's own
 * session: only an admin of the house. The web's action and deal_week on /v1
 * both call this. A new day for the week to start on that is still waiting
 * once the week in hand has ended is taken up here: this deal is that day's
 * week (docs/specs/steady-weeks.md, "Changing the day the week starts on").
 */
export async function dealThisWeek(caller: Caller, houseId: string, now: Date): Promise<Refusal | null> {
  const refused = await permitted(caller, houseId, "weeks:write");
  if (refused) return refused;

  const admin = createAdminClient();
  const { house: row, members } = await loadHouse(admin, houseId);
  const house = await takeUpWeekStart(admin, row, { now, byHand: true });
  const rules = rulesOf(house);
  const week = weekWindow(now, rules.timezone, rules.weekStarts);
  try {
    const { weekId } = await dealWeek(admin, house, members, week, now, true);
    if (!weekId) return { code: "P0001", message: "no_johns" };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // deal_week's own refusal: the week has a tick in it.
    return { code: message.includes("week_started") ? "P0001" : undefined, message };
  }
  return null;
}
