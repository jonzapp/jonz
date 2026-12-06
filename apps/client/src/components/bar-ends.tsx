import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ICON_ONLY, INSET, TAP } from '@/theme';

/**
 * Where the icons at either end of a strip sit: a title bar (a page's, or a
 * panel's beside the page), a sheet's top, and House's side panel's top.
 * One rule for every one of them: the outermost icon's line sits on the
 * cards' edge, GUTTER in from the strip's edge, at whichever end and
 * whichever icon it is, as back's chevron has sat since 5 Dec. The strip's
 * words start INSET further in, where a card's words do. Icons' squares
 * touch, so each glyph is the same distance from the next.
 *
 * Most icons are drawn out to their glyph's edge. Back's chevron and Close's
 * X are drawn well inside theirs, so at an end they hang out by that much
 * more, and their line lands on the edge with the rest.
 */

/** The room each side of an icon-only control's glyph in its TAP square. */
const GLYPH_SPARE = (TAP - ICON_ONLY) / 2;

/** How far in from its glyph's edge an icon's line starts, from where lucide draws it on its 24 grid. */
function drawnInset(grid: number): number {
  return Math.round((grid * ICON_ONLY) / 24);
}

/** From a strip's words (GUTTER + INSET in) out to an end icon's square, so its glyph is on the cards' edge. */
const END_SQUARE = INSET + GLYPH_SPARE;
/** Back's chevron is drawn from 8 in on lucide's grid. */
const BACK_HANG = drawnInset(8);
/** Close's X is drawn from 5 in. */
const CLOSE_HANG = drawnInset(5);

/** What sits at a strip's leading end, in a strip padded GUTTER + INSET: back's chevron (`back`), or another icon. */
export const leadingEnd = StyleSheet.create({
  icon: { marginLeft: -END_SQUARE },
  back: { marginLeft: -(END_SQUARE + BACK_HANG) },
});

/**
 * The icons at a strip's trailing end, in a strip padded GUTTER + INSET each
 * side: their squares touch, and the last one's line sits on the cards'
 * edge. With `close` the last one is a Close, which hangs out by its X's
 * spare room.
 */
export function TrailingEnd({
  children,
  close = false,
  style,
  testID,
}: {
  children: ReactNode;
  close?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View testID={testID} style={[styles.end, close ? styles.close : styles.icon, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  end: { flexShrink: 0, flexDirection: 'row', alignItems: 'center' },
  icon: { marginRight: -END_SQUARE },
  close: { marginRight: -(END_SQUARE + CLOSE_HANG) },
});
