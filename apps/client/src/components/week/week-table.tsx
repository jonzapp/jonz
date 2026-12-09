import { weekSpokenRow, weekWho, type BoardItem } from '@app/core';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Alert } from '@/components/alert';
import { Avatar } from '@/components/avatar';
import { Group, GroupItem } from '@/components/group';
import { DoneFold, useJohnRow, type JohnRowContext } from '@/components/john-row';
import { Row } from '@/components/row';
import { TableHead, tableWidth, type TableColumn } from '@/components/table';
import { Body } from '@/components/text';
import { LEADING, SPACE, TABULAR } from '@/theme';
import { useWords } from '@/hooks/use-words';

/** The fixed columns; the John's takes what's left. */
const WHO = 112;
const POINTS = 40;
const STATUS = 120;
/** Each column's size, named in useWeekColumns. */
const SIZES = { tick: { width: LEADING }, john: { flex: 1 }, who: { width: WHO }, points: { width: POINTS }, status: { width: STATUS } };
/** The room the table needs: with less (the main column beside the chat with Jonz), Week lists its Johns as a phone does. */
export const WEEK_TABLE_MIN = tableWidth(Object.values(SIZES));

/**
 * The laptop's Week: one row per John, the whole house in one group, within
 * the tab's 680, under the columns' names. Each row is the phone's Row with two columns of its own:
 * the tick box (yours ticks from it), the John and its meta line (the column
 * that flexes), whose it is, its points (earned, once it's finished), and
 * one cell for where it has got to or what to do about it (Undo, Vote).
 * Tapping a row opens the John sheet. Finished Johns fold away at the end,
 * with anything else that comes after them (`foot`: the Track record's
 * on-call rows and its Johns nobody was dealt).
 * The column names head the group as every Table's do, only for the eye:
 * each row says all of its columns to a screen reader.
 */
export function WeekTable({ rows, folded, context, foot }: { rows: BoardItem[]; folded: BoardItem[]; context: JohnRowContext; foot?: ReactNode }) {
  const columns = useWeekColumns();
  return (
    <View testID="week-table">
      <Group>
        <TableHead columns={columns} inside testID="week-table-head" />
        {rows.map((item) => (
          <WeekRow key={item.id} item={item} context={context} />
        ))}
        <DoneFold items={folded}>
          {folded.map((item) => (
            <WeekRow key={item.id} item={item} context={context} />
          ))}
        </DoneFold>
        {foot}
      </Group>
    </View>
  );
}

/** The columns' names over the rows, the tick box's column blank. */
function useWeekColumns(): TableColumn[] {
  const words = useWords();
  return [
    { key: 'tick', label: '', ...SIZES.tick },
    { key: 'john', label: words('week.table.columns.john'), ...SIZES.john },
    { key: 'who', label: words('week.table.columns.who'), ...SIZES.who },
    { key: 'points', label: words('week.table.columns.points'), ...SIZES.points, end: true },
    { key: 'status', label: words('week.table.columns.status'), ...SIZES.status, end: true },
  ];
}

/**
 * One John across the table's columns: the one Row, with whose it is and
 * its points as cells of their own, and the status cell as its trailing
 * item, kept beside its press target (it may hold Undo or Vote).
 */
function WeekRow({ item, context }: { item: BoardItem; context: JohnRowContext }) {
  const words = useWords();
  const john = useJohnRow(item, context);
  const mine = item.userId === context.userId;
  const name = context.nameOf(item.userId) ?? words('common.shell.formerHousemate');
  const who = weekWho(item.userId, context.userId, context.nameOf, words);
  return (
    <>
      <Row
        title={item.name}
        titleLines={2}
        meta={john.plan.rest}
        metaLines={2}
        kind={{ name: john.plan.kind, lid: item.kindColour ?? 'other' }}
        leading={john.leading}
        cells={
          <>
            <View style={[styles.who, styles.person]}>
              <Avatar name={name} userId={item.userId} me={mine} size={24} />
              <Body numberOfLines={1} style={styles.shrink}>
                {who}
              </Body>
            </View>
            <Body numberOfLines={1} style={[styles.points, styles.end, TABULAR]}>
              {String(john.plan.points)}
            </Body>
          </>
        }
        // Its points have their own column, so this cell is for anything else.
        trailing={<View style={[styles.status, styles.cell]}>{john.plan.trailing === 'points' ? null : john.trailing}</View>}
        trailingControl
        hazardEdge={john.plan.hazardEdge}
        onPress={john.open}
        accessibilityLabel={weekSpokenRow(item, john.plan.meta, who, john.plan.points, words)}
        testID="week-row"
      />
      {john.confirm}
      {john.problem ? (
        <GroupItem>
          <Alert message={john.problem} />
        </GroupItem>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  who: { width: WHO },
  person: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  points: { width: POINTS },
  status: { width: STATUS },
  end: { textAlign: 'right' },
  cell: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' },
});
