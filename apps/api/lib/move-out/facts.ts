import "server-only";

import { houseKind, languageOf, type HouseKind, type Language, type MoveOutFacts, type RecordJohn, type RecordWeek } from "@app/core";
import type { HandlerContext } from "@app/server";

type Tx = HandlerContext["tx"];

/** What a move-out record is made from, with the language and kind of house its words are in. */
export interface MoveOutRead {
  facts: MoveOutFacts;
  language: Language;
  kind: HouseKind;
  /** The house's currency: the page size follows it (Letter in the US and Canada, A4 elsewhere). */
  currency: string;
}

interface HouseRow {
  name: string;
  timezone: string;
  kind: string;
  currency: string;
}

interface RecordRows {
  weeks: RecordWeek[];
  assignments: RecordJohn[];
  shares: { week_id: string; user_id: string; share: number }[];
  crew: NonNullable<MoveOutFacts["record"]["crew"]>;
}

/**
 * Everything the record says, read as the person in the operation's own
 * transaction: the house's rows and house_record ask the same checks they
 * do in the app, so the record holds only what this person may see. Null
 * when they aren't in the house.
 */
export async function readMoveOut(tx: Tx, asking: { houseId: string; userId: string; now: Date }): Promise<MoveOutRead | null> {
  const { houseId, userId, now } = asking;
  const [house] = await tx<HouseRow[]>`select name, timezone, kind, currency from public.houses where id = ${houseId}::uuid`;
  const [me] = await tx<{ joined_at: Date; moving_out_on: string | null; language: string | null }[]>`
    select m.joined_at, m.moving_out_on::text as moving_out_on, p.language
    from public.members m join public.profiles p on p.id = m.user_id
    where m.house_id = ${houseId}::uuid and m.user_id = ${userId}::uuid`;
  if (!house || !me) return null;
  const [{ record }] = await tx<{ record: RecordRows }[]>`select public.house_record(${houseId}::uuid) as record`;
  return {
    facts: {
      house: { name: house.name, zone: house.timezone },
      mover: { userId, joinedAt: me.joined_at.toISOString(), movingOutOn: me.moving_out_on },
      names: await namesIn(tx, houseId),
      record: { weeks: record.weeks, johns: record.assignments, shares: record.shares, crew: record.crew, away: [] },
      now,
    },
    language: languageOf(me.language),
    kind: houseKind(house.kind),
    currency: house.currency,
  };
}

/** Everyone the house can name: who's in it now, and who moved out, by the name the Wall kept for them. */
export async function namesIn(tx: Tx, houseId: string): Promise<Record<string, string>> {
  const gone = await tx<{ user_id: string; who: string | null }[]>`
    select user_id, data ->> 'who' as who from public.events
    where house_id = ${houseId}::uuid and kind = 'moved_out' and user_id is not null
    order by created_at`;
  const here = await tx<{ user_id: string; display_name: string }[]>`
    select m.user_id, p.display_name from public.members m join public.profiles p on p.id = m.user_id
    where m.house_id = ${houseId}::uuid`;
  const names: Record<string, string> = {};
  for (const g of gone) if (g.who) names[g.user_id] = g.who;
  for (const h of here) names[h.user_id] = h.display_name;
  return names;
}
