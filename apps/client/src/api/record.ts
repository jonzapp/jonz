import { readDealt, type DealWhy, type RecordInput } from '@app/core';

import { snakeKeys } from './base';
import { callV1 } from './v1';

// The track record's rows: every week the house has had, each one's shares,
// every John handed out in them, and everyone's time away, read in one go on
// /v1 (house_record) and summed by core.

export type RecordRows = Omit<RecordInput, 'memberIds' | 'now' | 'zone'>;

export async function loadRecord(houseId: string): Promise<RecordRows> {
  const record = await callV1('house_record', { houseId });
  // core reads each row by its columns' own names. Shares and Johns of weeks
  // older than the ones read fall away in core, with their weeks.
  return {
    weeks: record.weeks.map((w) => snakeKeys(w) as RecordRows['weeks'][number]),
    shares: record.shares.map((r) => ({ week_id: r.weekId, user_id: r.userId, share: r.share })),
    johns: record.assignments.map((j) => snakeKeys(j) as RecordRows['johns'][number]),
    crew: record.crew.map((c) => snakeKeys(c) as NonNullable<RecordRows['crew']>[number]),
    away: record.away,
    // Left out by an API from before it: on-call turns then stay rows of their own.
    ...(record.onCall ? { onCall: record.onCall.map((p) => ({ week_id: p.weekId, john_id: p.johnId, user_id: p.userId, name: p.name })) } : {}),
  };
}

/**
 * Why the deal gave one John to whom it did (deal_why), for a John from an
 * earlier week, whose record row doesn't carry it: null when the deal
 * didn't say.
 */
export async function loadDealWhy(assignmentId: string): Promise<DealWhy | null> {
  return readDealt(await callV1('deal_why', { assignmentId }));
}
