import { withAlpha, type RecordMark } from '@app/core';
import { Animated, StyleSheet, View } from 'react-native';

import { barGrowth, useFirstShow, wave } from '@/components/motion';

import { HAIR, MARK_RADIUS, type Theme, useTheme } from '@/theme';

/** A week's bar: as tall as a Meta line's dot row, rounded like a lid. */
const BAR = 12;
/** The bars' corners. */
const BAR_RADIUS = MARK_RADIUS + 1;
/** The gap between bars. */
const BAR_GAP = HAIR + 2;
/** The most bars on one line before they wrap: half a year of weeks. */
const MOST_PER_LINE = 26;

/**
 * Each mark's colour, as Week's summary colours its parts: on time green,
 * late hi-vis, missed hazard, covering for someone in ink, let off, skipped and away
 * grey (muted ink at 40%), not done yet an outline, nothing dealt a fainter
 * grey (muted ink at 25%), which still shows on a Night card where the
 * hairline colour almost vanished.
 */
function markColour({ colors }: Theme, mark: RecordMark): { fill: string; edge?: string } {
  switch (mark) {
    case 'clean':
      return { fill: colors.good };
    case 'late':
      return { fill: colors.hivis };
    case 'missed':
      return { fill: colors.hazard };
    case 'covered':
      return { fill: colors.foreground };
    case 'letOff':
    case 'skipped':
    case 'away':
      return { fill: withAlpha(colors.mutedForeground, 0.4) };
    case 'open':
      return { fill: 'transparent', edge: colors.mutedForeground };
    case 'none':
      return { fill: withAlpha(colors.mutedForeground, 0.25) };
  }
}

/** How strong a week's bar is drawn when an admin changed something in it: paler, in its own colour. */
export const CHANGED_FADE = 0.45;

export interface StripCell {
  mark: RecordMark;
  /** An admin changed something in it: the bar is drawn paler (CHANGED_FADE). */
  changed?: boolean;
}

/** One bar, flexed to its share of the line (or a key's fixed width); `grows` from the left as its row first shows. */
function Bar({ cell, keyed = false, grows }: { cell: StripCell | null; keyed?: boolean; grows?: Animated.AnimatedInterpolation<number> }) {
  const theme = useTheme();
  if (cell === null) return <View style={styles.bar} />;
  const { fill, edge } = markColour(theme, cell.mark);
  return (
    <Animated.View
      aria-hidden
      testID={`bar-${cell.mark}`}
      style={[
        keyed ? styles.keyBar : styles.bar,
        { backgroundColor: fill },
        edge ? { borderWidth: 1.5, borderColor: edge } : null,
        cell.changed ? { opacity: CHANGED_FADE } : null,
        grows ? { transformOrigin: 'left', transform: [{ scaleX: grows }] } : null,
      ]}
    />
  );
}

/**
 * The strip's lines. With `columns`, each holds that many slots, and a short
 * run leaves the rest empty (or grey, `toCome`). Without, the bars fill the
 * width: one bar is the whole line, four share it in quarters, and past
 * MOST_PER_LINE they wrap onto as few lines as fit, shared out evenly.
 */
function stripLines(cells: readonly StripCell[], columns: number | undefined, toCome: boolean): (StripCell | null)[][] {
  if (columns === undefined) {
    const count = Math.max(1, Math.ceil(cells.length / MOST_PER_LINE));
    const lines: StripCell[][] = [];
    for (let i = 0, at = 0; i < count; i++) {
      const n = Math.ceil((cells.length - at) / (count - i));
      lines.push(cells.slice(at, at + n));
      at += n;
    }
    return lines;
  }
  const per = Math.max(1, columns);
  const lines: (StripCell | null)[][] = [];
  for (let i = 0; i < Math.max(cells.length, 1); i += per) {
    lines.push(Array.from({ length: per }, (_, j) => cells[i + j] ?? (toCome ? { mark: 'none' as const } : null)));
  }
  return lines;
}

/**
 * Weeks as bars that share the width they're given, one per week (on the
 * Track record's Week, one per John), oldest first. Today's Your weeks card
 * and the Track record draw the same strip. On the Track record the bars
 * always fill the row, however few. `columns` instead fixes how many slots a
 * line holds (Today's eight weeks), and with `toCome` the slots past the
 * last week are grey, the weeks still to come.
 */
export function WeekStrip({
  cells,
  columns,
  toCome = false,
  testID = 'week-strip',
}: {
  cells: readonly StripCell[];
  columns?: number;
  toCome?: boolean;
  testID?: string;
}) {
  const lines = stripLines(cells, columns, toCome);
  // The weeks grow in one after another, oldest first, the first time the strip shows.
  const { total, bar } = wave(lines.reduce((n, line) => n + line.length, 0));
  const shown = useFirstShow(total);
  let at = 0;
  return (
    <View style={styles.strip} aria-hidden testID={testID}>
      {lines.map((line, i) => (
        <View key={i} style={styles.line}>
          {line.map((cell, j) => (
            <Bar key={j} cell={cell} grows={barGrowth(shown, bar(at++))} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** One bar on its own, for a colour key. */
export function KeyBar({ mark, changed = false }: { mark: RecordMark; changed?: boolean }) {
  return <Bar cell={{ mark, changed }} keyed />;
}

const styles = StyleSheet.create({
  strip: { gap: BAR_GAP },
  line: { flexDirection: 'row', gap: BAR_GAP },
  bar: { flex: 1, height: BAR, borderRadius: BAR_RADIUS },
  keyBar: { width: BAR * 2, height: BAR, borderRadius: BAR_RADIUS },
});
