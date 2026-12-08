import { onCallHazard, onCallLine, onCallSheetId, type OnCallWeek, type RecordWeek } from '@app/core';

import { Avatar } from '@/components/avatar';
import type { JohnRowContext } from '@/components/john-row';
import { useJohnSheet } from '@/components/john-sheet';
import { Row } from '@/components/row';
import { useWords } from '@/hooks/use-words';

/**
 * A week's on-call Johns on the Track record (Glyn, 8 Dec 2026, option A):
 * one row each, whoever was on call (their picture), and how its turns
 * went ("You’re on call, 2 done"), with the hazard edge once one was
 * missed. Each opens its sheet, which lists each time and adds the times
 * nobody marked. Nothing in a week with no on-call John.
 */
export function OnCallRows({ week, rows, context }: { week: RecordWeek; rows: readonly OnCallWeek[]; context: JohnRowContext }) {
  const words = useWords();
  const sheet = useJohnSheet();
  const viewing = { viewerId: context.userId, nameOf: context.nameOf, now: context.now, words };
  return rows.map((row) => (
    <Row
      key={row.johnId}
      title={row.name}
      titleLines={2}
      meta={onCallLine(row, week, viewing)}
      metaLines={2}
      leading={<Avatar name={context.nameOf(row.holderId) ?? words('common.shell.formerHousemate')} userId={row.holderId} me={row.holderId === context.userId} />}
      hazardEdge={onCallHazard(row)}
      onPress={() => sheet.open(onCallSheetId(week.id, row.johnId))}
      testID="on-call-row"
    />
  ));
}
