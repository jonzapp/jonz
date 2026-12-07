import "server-only";

import { firstName, houseKind, idsIn, rulesOf, shareLabel, type CrewChangeRequest } from "@app/core";

import { pushNotifier } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";

import type { Caller, Refusal } from "./disputes";

// Changing who did a John while it's being checked (docs/specs/claims.md,
// "Changing who did it") needs a server for one thing, as a roll call does:
// telling the people it names. Who may change what is change_crew's
// (supabase/migrations/20270131090000_crew_changes.sql).

/**
 * Who did a John now. Anyone added hears what they earn ("Sam added you to
 * Bins, +2 pts"), anyone taken off hears that it isn't theirs now, and when
 * someone adds or takes off only themselves, whoever did it hears so.
 */
export async function changeCrew(
  caller: Caller,
  { assignmentId, crew }: CrewChangeRequest,
): Promise<{ refusal: Refusal } | { people: number }> {
  const { data: people, error } = await caller.db.rpc("change_crew", { p_assignment: assignmentId, p_crew: crew });
  if (error) return { refusal: error };

  const admin = createAdminClient();
  const notify = pushNotifier(admin);
  if (!notify) return { people };
  // The change's own post says what it did; read through the caller's session first, so this only reaches their house.
  const { data: place } = await caller.db
    .from("assignments")
    .select("id, name, job_id, houses(kind, timezone, currency, week_starts, stake_minor, late_forfeit_minor, missed_forfeit_minor, dispute_hours, cover_grace_hours, late_hours, deal_mode, deal_budget)")
    .eq("id", assignmentId)
    .single();
  if (!place?.houses) return { people };
  const { data: post } = await admin
    .from("events")
    .select("data")
    .eq("assignment_id", assignmentId)
    .eq("kind", "crew")
    .eq("user_id", caller.userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const data = (post?.data ?? {}) as Record<string, unknown>;
  const { data: shares } = await admin.from("crew_members").select("user_id, points").eq("job_id", place.job_id ?? place.id);
  const { data: me } = await caller.db.from("profiles").select("display_name").eq("id", caller.userId).single();
  const who = firstName(me?.display_name ?? "Someone");
  const message = { url: "/today", kind: "checks" as const, zone: rulesOf(place.houses).timezone, tag: `john:${assignmentId}`, houseKind: houseKind(place.houses.kind) };
  const others = (key: string) => idsIn(data[key]).filter((id) => id !== caller.userId);

  for (const id of others("added")) {
    const points = Number(shares?.find((s) => s.user_id === id)?.points ?? 0);
    await notify([id], { ...message, title: (w) => w("john.crew.pushAdded", { who, john: place.name, points: shareLabel(points, w) }), body: (w) => w("john.crew.pushAddedBody") });
  }
  const removed = others("removed");
  if (removed.length > 0) {
    await notify(removed, { ...message, title: (w) => w("john.crew.pushRemoved", { who, john: place.name }), body: (w) => w("john.crew.pushRemovedBody") });
  }
  const doer = typeof data.for === "string" && data.for !== caller.userId ? data.for : null;
  if (doer && (data.how === "joined" || data.how === "left")) {
    const joined = data.how === "joined";
    await notify([doer], {
      ...message,
      title: (w) => w(joined ? "john.crew.pushJoined" : "john.crew.pushLeft", { who, john: place.name }),
      body: (w) => w(joined ? "john.crew.pushJoinedBody" : "john.crew.pushLeftBody"),
    });
  }
  return { people };
}
