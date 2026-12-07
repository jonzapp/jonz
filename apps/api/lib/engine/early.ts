import { must, type Db } from "./shared";

// The deal's side of doing a John early (claims.md, part 4): a John said done
// with no turn dealt since is its next turn, so the deal that would hand it
// out counts it instead.

/**
 * Johns done early as their next turn that no deal has counted yet (claims.md,
 * part 4), oldest first, from before this week; dealt again, this week's own
 * count comes back. Each is spent by the first deal its John is due in.
 */
export async function readEarly(db: Db, houseId: string, startsOn: string) {
  const rows = must(
    await db
      .from("assignments")
      .select("id, john_id, done_at, weeks!inner(starts_on)")
      .eq("house_id", houseId)
      .eq("done_early", true)
      .or(`spent_on.is.null,spent_on.eq.${startsOn}`)
      .lt("weeks.starts_on", startsOn)
      .order("done_at"),
    "early turns",
  );
  const ids = new Map<string, string[]>();
  for (const r of rows) if (r.john_id) ids.set(r.john_id, [...(ids.get(r.john_id) ?? []), r.id]);
  return { counts: new Map([...ids].map(([john, xs]) => [john, xs.length])), ids };
}
