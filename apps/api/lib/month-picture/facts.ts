import "server-only";

import { houseKind, languageOf, type Currency, type Language, type RecordJohn, type RecordWeek, type ReportFacts } from "@app/core";
import type { HandlerContext } from "@app/server";

import { namesIn } from "@/lib/move-out/facts";

type Tx = HandlerContext["tx"];

/** What a month's picture is made from, and the language of whoever asked. */
export interface MonthPictureRead {
  facts: ReportFacts;
  language: Language;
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
  crew: NonNullable<ReportFacts["record"]["crew"]>;
}

/**
 * The month as the monthly report reads it (lib/pass/report.ts), read as
 * the person in the operation's own transaction: the house's rows and
 * house_record ask the same checks they do in the app. No money: the
 * picture never shows it. Null when they aren't in the house.
 */
export async function readMonthPicture(tx: Tx, asking: { houseId: string; userId: string; month: string }): Promise<MonthPictureRead | null> {
  const { houseId, userId, month } = asking;
  const [house] = await tx<HouseRow[]>`select name, timezone, kind, currency from public.houses where id = ${houseId}::uuid`;
  const [me] = await tx<{ language: string | null }[]>`
    select p.language from public.members m join public.profiles p on p.id = m.user_id
    where m.house_id = ${houseId}::uuid and m.user_id = ${userId}::uuid`;
  if (!house || !me) return null;
  const living = await tx<{ user_id: string; role: string; streak: number }[]>`
    select user_id, role, streak from public.members where house_id = ${houseId}::uuid order by joined_at`;
  const [{ record }] = await tx<{ record: RecordRows }[]>`select public.house_record(${houseId}::uuid) as record`;
  const kind = houseKind(house.kind);
  return {
    facts: {
      month,
      house: { name: house.name, kind, currency: house.currency as Currency, zone: house.timezone },
      // Shares and time away only colour the Track record's squares; the report's bars leave them out too.
      record: { weeks: record.weeks, johns: record.assignments, crew: record.crew, shares: [], away: [], memberIds: living.map((m) => m.user_id) },
      names: new Map(Object.entries(await namesIn(tx, houseId))),
      streaks: new Map(living.map((m) => [m.user_id, m.streak])),
      parents: new Set(kind === "family" ? living.filter((m) => m.role === "admin").map((m) => m.user_id) : []),
      money: null,
      pocket: null,
    },
    language: languageOf(me.language),
  };
}
