import { withAlpha, type WeekPart, type WeekSummary } from '@app/core';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { barGrowth, useFirstShow } from '@/components/motion';

import { Meta, RowTitle } from '@/components/text';
import { GROW, HAIR, INSET, MARK_GAP, MARK_RADIUS, RADIUS, SPACE, TAP, type Theme, useTheme } from '@/theme';
import { useWords } from '@/hooks/use-words';

/**
 * Each part's colour: done green (a fresh tick too), disputed ink, overdue
 * hazard, to go grey (muted ink at 40%, which reads on the pavement in both
 * looks, where the hairline colour vanishes at night).
 */
function partColour({ colors }: Theme, part: WeekPart): string {
  return {
    done: colors.good,
    disputed: colors.foreground,
    overdue: colors.hazard,
    toGo: withAlpha(colors.mutedForeground, 0.4),
  }[part];
}

/**
 * How the house's week is going, on the page rather than in a card: the
 * week's days and when it ends, an 8pt bar of parts that add up to the
 * week's Johns, and under it a legend whose parts filter the list (pressed
 * again, it shows everything). The part that's on says so as Button's
 * `chosen` does: `aria-pressed` on the web, `aria-selected` elsewhere. While
 * one is on, the bar's other parts fade; a part with nothing in it is muted
 * and can't be pressed. On Today's glance, `note` says who's away, under the
 * legend.
 */
export function WeekSummaryBar({
  range,
  summary,
  filter,
  onFilter,
  note,
}: {
  /** "19–25 Oct, ends tonight", from core's weekRangeLine. */
  range: string;
  summary: WeekSummary;
  filter: WeekPart | null;
  /** Pressing a legend part. Without it the legend is one Meta line ("3 done, 5 to go"): Today's glance. */
  onFilter?: (part: WeekPart) => void;
  note?: string | null;
}) {
  const words = useWords();
  const theme = useTheme();
  const { colors, type } = theme;
  const shown = summary.parts.filter((p) => p.count > 0);
  // The bar grows in from the left the first time it shows.
  const grows = barGrowth(useFirstShow(GROW));
  return (
    // A region on the web, named for what it sums up.
    <View accessibilityRole="summary" accessibilityLabel={words('week.summary.soFar')} testID="week-summary" style={styles.summary}>
      <View style={styles.top}>
        <Meta numberOfLines={1} style={styles.range}>
          {range}
        </Meta>
      </View>
      <View accessible accessibilityRole="image" accessibilityLabel={summary.spoken} testID="week-bar" style={styles.bar}>
        <Animated.View testID="week-bar-grows" style={[styles.grows, { transform: [{ scaleX: grows }] }]}>
          {shown.length === 0 ? (
            <View style={[styles.segment, { backgroundColor: partColour(theme, 'toGo') }]} />
          ) : (
            shown.map((p) => (
              <View
                key={p.part}
                testID={`bar-${p.part}`}
                style={[
                  styles.segment,
                  { flexGrow: p.count, backgroundColor: partColour(theme, p.part) },
                  filter !== null && filter !== p.part && styles.faded,
                ]}
              />
            ))
          )}
        </Animated.View>
      </View>
      {onFilter == null ? (
        <Meta numberOfLines={1} style={styles.parts} testID="week-parts">
          {summary.parts
            .filter((p) => p.count > 0)
            .map((p) => `${p.count} ${p.label}`)
            .join(', ')}
        </Meta>
      ) : (
        <View style={styles.legend}>
          {/* Only the parts this week has, as Track record's key: no "0 disputed". */}
          {summary.parts.filter((p) => p.count > 0 || p.part === filter).map((p) => {
            const chosen = filter === p.part;
            const empty = p.count === 0;
            // A toggle's state: the web hears aria-pressed, which React Native lacks.
            const state = Platform.OS === 'web' ? ({ 'aria-pressed': chosen } as object) : { 'aria-selected': chosen };
            return (
              <Pressable
                key={p.part}
                accessibilityRole="button"
                accessibilityLabel={words('week.summary.part', { count: p.count, label: p.label })}
                accessibilityHint={words('week.summary.showOnly')}
                {...state}
                aria-disabled={empty}
                disabled={empty}
                onPress={() => onFilter(p.part)}
                testID={`legend-${p.part}`}
                style={styles.part}
              >
                {({ pressed }) => (
                  <>
                    {/* The tint reaches past the words, so they keep their full width. */}
                    {chosen || pressed ? (
                      <View
                        pointerEvents="none"
                        style={[styles.tint, { backgroundColor: pressed ? withAlpha(colors.foreground, 0.06) : colors.secondary }]}
                      />
                    ) : null}
                    <View style={styles.figure}>
                      <View
                        aria-hidden
                        style={[styles.swatch, { backgroundColor: partColour(theme, p.part) }, empty && styles.faded]}
                      />
                      <RowTitle numberOfLines={1} style={empty ? { color: colors.mutedForeground } : undefined}>
                        {String(p.count)}
                      </RowTitle>
                    </View>
                    <Text numberOfLines={1} style={[type.meta, chosen && { color: colors.foreground }]}>
                      {p.label}
                    </Text>
                  </>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
      {note ? (
        <Meta style={styles.note} testID="week-away">
          {note}
        </Meta>
      ) : null}
    </View>
  );
}

/** How far a legend part's tint reaches past its words, either side. */
const PART_PAD = SPACE.xs;

/** The bar's height: its ends are half of it. */
const BAR = 8;

const styles = StyleSheet.create({
  summary: { paddingHorizontal: INSET },
  top: { minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  range: { flexShrink: 1 },
  bar: { flexDirection: 'row', gap: HAIR, height: BAR, marginTop: SPACE.sm, borderRadius: BAR / 2, overflow: 'hidden' },
  segment: { flexGrow: 1, flexBasis: 0 },
  grows: { flex: 1, flexDirection: 'row', gap: HAIR, transformOrigin: 'left' },
  faded: { opacity: 0.3 },
  // Spread from the words' line to the bar's right end: the first part starts where the date and the bar
  // start, the last ends where the bar ends, as every key starts on the words' line (Glyn, 5 Dec).
  legend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: SPACE.xs, columnGap: SPACE.xs },
  // Each part as wide as its words (a thumb wide at least): "disputed" and "overdue" stay whole on a small phone.
  part: {
    flexGrow: 0,
    flexShrink: 1,
    flexBasis: 'auto',
    minWidth: TAP,
    minHeight: TAP + SPACE.xs,
    justifyContent: 'center',
    paddingVertical: SPACE.xs,
  },
  tint: { position: 'absolute', top: 0, bottom: 0, left: -PART_PAD, right: -PART_PAD, borderRadius: RADIUS },
  figure: { flexDirection: 'row', alignItems: 'center', gap: MARK_GAP },
  swatch: { width: 8, height: 8, borderRadius: MARK_RADIUS },
  parts: { marginTop: SPACE.sm },
  note: { marginTop: SPACE.xs },
});
