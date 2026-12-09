import { PanelLeftCloseIcon, PanelLeftOpenIcon, type LucideIcon } from 'lucide-react-native';
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { CountBadge } from '@/components/badge';
import { IconButton } from '@/components/icon-button';
import { onMac } from '@/components/kbd';
import { roomChanged } from '@/components/slide-panel';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { foldRail } from '@/hooks/use-rail';
import { useWords } from '@/hooks/use-words';
import { ZZ_BAR, ZzIcon, ZzTile } from '@/zz-sel';
import { FONT, GUTTER, ICON_ONLY, INSET, MARK_RADIUS, RAIL, RAIL_SLIM, SLIDE, SPACE, TAP, useTheme } from '@/theme';

/**
 * From the open rail's right edge to the fold button's square, so the
 * panel it draws (3 in on lucide's 24 grid) ends as far in as the house's
 * name starts from the left (GUTTER + INSET - SPACE.sm).
 */
export const FOLD_IN = GUTTER + INSET - SPACE.sm - (TAP - ICON_ONLY) / 2 - Math.round((3 * ICON_ONLY) / 24);

/**
 * The side bar's frame on a laptop, the house's and the owner's: RAIL wide,
 * or RAIL_SLIM folded. Folding or unfolding, its edge slides over SLIDE ms
 * and the page beside it follows, as a docked panel's does (`SlidePanel`):
 * what it holds is drawn at the new width from the start, anchored to the
 * window's edge, and its edge uncovers or covers it. With reduced motion it
 * is simply the new width. It sits over the page, so an icon's tooltip can
 * run out past its edge.
 */
export function RailFrame({
  folded,
  style,
  testID,
  children,
}: {
  folded: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: ReactNode;
}) {
  const reduce = useReduceMotion();
  const width = folded ? RAIL_SLIM : RAIL;
  const [size] = useState(() => new Animated.Value(width));
  // The width it last came to rest at: it slides only when it's folded or unfolded, not when it's first drawn.
  const [settled, setSettled] = useState(width);
  const moving = !reduce && settled !== width;
  useEffect(() => {
    if (!moving) {
      size.setValue(width);
      return;
    }
    const run = Animated.timing(size, { toValue: width, duration: SLIDE, easing: Easing.inOut(Easing.cubic), useNativeDriver: false });
    run.start(({ finished }) => {
      if (!finished) return;
      setSettled(width);
      roomChanged();
    });
    return () => run.stop();
  }, [moving, width, size]);
  // With nothing moving, the page measures itself in the same frame the rail changes width.
  useLayoutEffect(() => {
    if (reduce) roomChanged();
  }, [width, reduce]);
  return (
    <Animated.View testID={testID} style={[style, styles.frame, { width: reduce ? width : size }, moving && styles.moving]}>
      <View style={[styles.inner, { width }]}>{children}</View>
    </Animated.View>
  );
}

/**
 * Folds the side bar to its icons, or unfolds it to their names: at the top
 * of the rail, beside the house's name (or the Owner chip), and over the
 * icons once folded. Ctrl B (⌘B on a Mac) does the same, said in its tooltip.
 */
export function FoldButton({ folded }: { folded: boolean }) {
  const words = useWords();
  return (
    <IconButton
      icon={folded ? PanelLeftOpenIcon : PanelLeftCloseIcon}
      label={words(folded ? 'common.shell.unfold' : 'common.shell.fold')}
      keys={words('common.keys.ctrlB', { mac: onMac() ? 'yes' : 'no' })}
      expanded={!folded}
      onPress={() => foldRail(!folded)}
      testID="rail-fold"
    />
  );
}

/**
 * One place on the folded rail: its icon with its name under it, as a
 * phone's tab shows it, the current one ink with the 3pt hi-vis marker at
 * the rail's edge; a count over the icon, as the phone's Today tab has.
 * `small` is a page under its tab on the owner's rail: its name alone, in
 * the tab label's size, bold only when it's the one open. Whatever a `Link`
 * hands a Pressable (`asChild`), or a tab's own press, comes through.
 */
export function SlimPlace({
  icon: Icon,
  label,
  on,
  badge = 0,
  small = false,
  stroke,
  ...press
}: {
  icon?: LucideIcon;
  label: string;
  on: boolean;
  badge?: number;
  small?: boolean;
  /** The icon's line, where it isn't lucide's own (the house's tabs draw theirs as the mark's J). */
  stroke?: object;
} & Omit<PressableProps, 'style' | 'children'>) {
  const { colors, type } = useTheme();
  const ink = on ? colors.foreground : colors.mutedForeground;
  return (
    <Pressable {...press} style={small ? styles.small : styles.place}>
      <ZzTile on={on} />
      {on && ZZ_BAR ? <View aria-hidden style={[styles.marker, { backgroundColor: colors.hivis }]} /> : null}
      {Icon ? (
        <View>
          <ZzIcon icon={Icon} on={on} ink={ink} stroke={stroke} />
          {badge > 0 ? (
            <View style={styles.badge}>
              <CountBadge count={badge} ring />
            </View>
          ) : null}
        </View>
      ) : null}
      <Text numberOfLines={2} style={[type.tabLabel, styles.words, { color: ink }, small && !on && styles.quiet]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Over the page beside it, so a tooltip can run past its edge; its edge cuts off what it holds only while it slides.
  frame: { zIndex: 1 },
  moving: { overflow: 'hidden' },
  inner: { flexGrow: 1 },
  // A phone's tab is 56 tall: the folded rail's places are the same.
  place: { minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: SPACE.xs, paddingHorizontal: SPACE.xs },
  small: { minHeight: TAP, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACE.xs },
  words: { textAlign: 'center' },
  // A page under its tab that isn't open: in the body's weight, so the open one stands out as the open rail's does.
  quiet: { fontFamily: FONT.regular },
  marker: {
    position: 'absolute',
    left: 0,
    top: SPACE.sm,
    bottom: SPACE.sm,
    width: 3,
    borderTopRightRadius: MARK_RADIUS,
    borderBottomRightRadius: MARK_RADIUS,
  },
  badge: { position: 'absolute', top: -7, left: 14 },
});
