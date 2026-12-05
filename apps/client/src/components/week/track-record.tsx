import { firstName, recordCounts, recordPct, type RecordCell, type RecordMark, type RecordRow, type StandingExtra, type Words } from '@app/core';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Group, GroupItem, Hairline, useRowInset } from '@/components/group';
import { Money } from '@/components/house-page/money';
import { Meta, RowTitle } from '@/components/text';
import { KeyBar, MonthBars, WeekStrip } from '@/components/week/week-strip';
import { useWords } from '@/hooks/use-words';
import { ROW_GAP, SPACE, useTheme } from '@/theme';

/**
 * The track record's grid: one row per person, their on-time share as the
 * figure, their bars under their name (on Year, a split bar a month), and
 * what they add up to under those. Each row's bars fill its width, however
 * few: one John is one bar across the row. A row opens that person's
 * breakdown: on a phone as a page of its own, on a laptop beside the grid,
 * where `chosenId`'s row has an ink edge and no fill. `foot` is the grid's
 * last line, inside it: its key. On House's Standings, `extra` adds each
 * row's streak, skips and swap ready after its counts, and its money at the end.
 */
export function RecordGrid({
  rows,
  viewerId,
  nameOf,
  onOpen,
  chosenId = null,
  foot,
  extra,
}: {
  rows: readonly RecordRow[];
  viewerId: string;
  /** Anyone's name by id. */
  nameOf: (userId: string) => string;
  /** Opens a row's breakdown; without it the rows are only read (one person's own page). */
  onOpen?: (userId: string) => void;
  /** Whose breakdown is open beside the grid, on a laptop. */
  chosenId?: string | null;
  /** The grid's last line, inside it: its key. */
  foot?: ReactNode;
  /** Standings: what a row adds after its counts (standingExtras). */
  extra?: (userId: string) => StandingExtra | null;
}) {
  return (
    <Group testID="record-grid">
      {rows.map((row, i) => (
        <RecordLine
          key={row.userId}
          row={row}
          first={i === 0}
          you={row.userId === viewerId}
          name={nameOf(row.userId)}
          onOpen={onOpen}
          chosen={row.userId === chosenId}
          extra={extra?.(row.userId) ?? null}
        />
      ))}
      {foot}
    </Group>
  );
}

function RecordLine({
  row,
  first,
  you,
  name,
  onOpen,
  chosen,
  extra,
}: {
  row: RecordRow;
  /** The top row, which names the months on Year. */
  first: boolean;
  you: boolean;
  name: string;
  onOpen?: (userId: string) => void;
  chosen: boolean;
  extra: StandingExtra | null;
}) {
  const words = useWords();
  const { colors, type } = useTheme();
  const inset = useRowInset();
  const [pressed, setPressed] = useState(false);
  // A list (rows that open) says You and first names, as Standings and Week do; one person's own page, their whole name.
  const title = onOpen ? (you ? words('house.page.you') : firstName(name)) : you ? words('week.record.you', { name }) : name;
  const pct = recordPct(row.onTimePct, words);
  const counts = [recordCounts(row.counts, words), ...(extra?.perks ?? [])].filter(Boolean).join(', ');
  const said = extra?.money == null ? null : extra.losing ? words('house.page.losing', { amount: extra.money }) : extra.money;
  return (
    <Pressable
      accessibilityRole={onOpen ? 'button' : undefined}
      accessibilityLabel={[title, `${pct} ${words('week.record.onTime').toLowerCase()}`, counts, said].filter(Boolean).join(', ')}
      aria-current={chosen || undefined}
      disabled={!onOpen}
      onPress={onOpen ? () => onOpen(row.userId) : undefined}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      testID="record-row"
      style={[styles.row, { paddingHorizontal: inset }, pressed && { backgroundColor: colors.secondary }]}
    >
      <Hairline />
      {chosen ? <View aria-hidden pointerEvents="none" style={[styles.chosen, { backgroundColor: colors.foreground }]} /> : null}
      <View style={styles.head}>
        <Avatar name={name} userId={row.userId} me={you} size={24} />
        <RowTitle numberOfLines={1} style={styles.name}>
          {title}
        </RowTitle>
        <Text style={[type.rowTitle, styles.pct]}>{pct}</Text>
      </View>
      {/* With nothing to show yet, just the name and its dash: no empty strip, no "0 on time". */}
      {row.months ? <MonthBars months={row.months} labels={first} /> : row.cells.length > 0 ? <WeekStrip cells={row.cells} /> : null}
      {row.months || row.cells.length > 0 ? (
        <View style={styles.foot}>
          <Meta numberOfLines={2} style={styles.counts}>
            {counts}
          </Meta>
          {extra?.money != null ? <Money value={extra.money} losing={extra.losing} /> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

/** A bar an admin changed other than by letting it off: "Let off by an admin" already names those in the key. */
export const changedOther = (c: RecordCell) => Boolean(c.changed) && c.mark !== 'letOff';

/**
 * What the bars mean, as a grid's last line (its `foot`): a sentence on what
 * a bar is, then each colour that shows on the grid in a word or two, on one
 * line where they fit. `marks` are the ones to name: a grid whose sentence
 * says this week is outlined leaves out "open".
 */
export function RecordKey({ about, marks, changed = false }: { about: string; marks: readonly RecordMark[]; changed?: boolean }) {
  const words = useWords();
  return (
    <GroupItem testID="record-key">
      <View style={styles.keyBody}>
        <Meta>{about}</Meta>
        {marks.length > 0 || changed ? (
          <View accessibilityRole="list" accessibilityLabel={words('week.record.key')} style={styles.key}>
            {marks.map((mark) => (
              <View key={mark} style={styles.keyItem}>
                <KeyBar mark={mark} changed={mark === 'letOff'} />
                <Meta>{keyWord(mark, words)}</Meta>
              </View>
            ))}
            {changed ? (
              <View style={styles.keyItem}>
                <KeyBar mark="clean" changed />
                <Meta>{words('week.record.changed')}</Meta>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </GroupItem>
  );
}

/** A colour's word in the key: "Late", rather than "Something late", as the sentence above says a bar is its worst. */
function keyWord(mark: RecordMark, words: Words): string {
  return mark === 'open' || mark === 'none' ? words(`week.record.marks.${mark}` as const) : words(`week.record.parts.${mark}` as const);
}

const styles = StyleSheet.create({
  // The counts take the room; the money keeps its own at the end, on their first line.
  foot: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACE.sm },
  counts: { flex: 1 },
  row: { paddingVertical: SPACE.md, gap: SPACE.sm },
  // The open one's ink edge, as on a chosen row of an owner's table.
  chosen: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  head: { flexDirection: 'row', alignItems: 'center', gap: ROW_GAP },
  name: { flex: 1, minWidth: 0 },
  pct: { flexShrink: 0 },
  keyBody: { gap: SPACE.sm },
  key: { flexDirection: 'row', flexWrap: 'wrap', columnGap: SPACE.lg, rowGap: SPACE.xs },
  keyItem: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
});
