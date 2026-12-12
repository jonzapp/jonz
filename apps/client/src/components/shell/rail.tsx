import { withAlpha } from '@app/core';
import { PanelLeftCloseIcon, PanelLeftOpenIcon, type LucideIcon } from 'lucide-react-native';
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type HostInstance,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { CountBadge } from '@/components/badge';
import { RING_EDGE } from '@/components/focus-rings';
import { Kbd, onMac } from '@/components/kbd';
import { roomChanged } from '@/components/slide-panel';
import { useTooltip } from '@/components/tooltip';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { foldRail } from '@/hooks/use-rail';
import { useWords } from '@/hooks/use-words';
import {
  FONT,
  GUTTER,
  ICON_ONLY,
  ICON_PRESS_FADE,
  INSET,
  PILL_TALL,
  PLACE_PILL,
  PLACE_PILL_BESIDE,
  pressTint,
  RADIUS,
  RAIL,
  RAIL_SLIM,
  SLIDE,
  SPACE,
  TAB,
  TAP,
  useTheme,
} from '@/theme';

/** A place's icon: lucide's 24 grid, in the J's heavier line unless a `stroke` says otherwise. */
const PLACE_ICON = 24;

/**
 * From the rail's left edge to the fold button on the open rail, so its
 * glyph sits right over the places' icons (PLACE_ICON wide, starting
 * GUTTER + INSET - SPACE.sm in); it stops as far from the right edge, as
 * wide as Search under it.
 */
const FOLD_IN = GUTTER + INSET - SPACE.sm + PLACE_ICON / 2 - TAP / 2;

/** The fold button's top left corner in one of the rail's two layouts, from the rail's own top left. */
interface Spot {
  x: number;
  y: number;
}

/** Where the fold button goes in each layout, as their `FoldSpot`s said. */
interface Spots {
  open?: Spot;
  folded?: Spot;
}

/** How a layout's `FoldSpot` tells the rail where the fold button goes in it. */
const FoldSpotsContext = createContext<((folded: boolean, node: HostInstance | null) => void) | null>(null);

/**
 * The side bar's frame on a laptop, the house's and the owner's: RAIL wide,
 * or RAIL_SLIM folded. Folding or unfolding, its edge slides over SLIDE ms
 * and the page beside it follows, as a docked panel's does (`SlidePanel`):
 * what it holds is drawn at the new width from the start, anchored to the
 * window's edge, and its edge uncovers or covers it, the old layout fading
 * out under the new one as it goes. With reduced motion it is simply the
 * new width. It sits over the page, so an icon's tooltip can
 * run out past its edge. It draws the fold button itself, over the spot
 * each layout gives it (`FoldSpot`), so the button can move between them.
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
  // The layout it last drew, and while the edge slides, the one it's leaving, drawn fading out under the new one.
  const [drawn, setDrawn] = useState({ folded, children });
  const [leaving, setLeaving] = useState<ReactNode>(null);
  if (drawn.folded !== folded || drawn.children !== children) {
    setDrawn({ folded, children });
    if (drawn.folded !== folded) setLeaving(reduce ? null : drawn.children);
  }
  // Before the browser paints, so the fold button is never drawn a frame at the old width.
  useLayoutEffect(() => {
    if (!moving) {
      size.setValue(width);
      return;
    }
    const run = Animated.timing(size, { toValue: width, duration: SLIDE, easing: Easing.inOut(Easing.cubic), useNativeDriver: false });
    run.start(({ finished }) => {
      if (!finished) return;
      setSettled(width);
      setLeaving(null);
      roomChanged();
    });
    return () => run.stop();
  }, [moving, width, size]);
  // With nothing moving, the page measures itself in the same frame the rail changes width.
  useLayoutEffect(() => {
    if (reduce) roomChanged();
  }, [width, reduce]);
  const inner = useRef<HostInstance>(null);
  // Each layout's spot as it last drew it, and where that put the fold button.
  const nodes = useRef<{ open?: HostInstance | null; folded?: HostInstance | null }>({});
  const [spots, setSpots] = useState<Spots>({});
  const measure = useCallback(() => {
    for (const at of [false, true]) {
      measureIn(at ? nodes.current.folded : nodes.current.open, inner.current, (spot) =>
        setSpots((now) => {
          const was = at ? now.folded : now.open;
          if (was && was.x === spot.x && was.y === spot.y) return now;
          return at ? { ...now, folded: spot } : { ...now, open: spot };
        }),
      );
    }
  }, []);
  const place = useCallback(
    (at: boolean, node: HostInstance | null) => {
      if (at) nodes.current.folded = node;
      else nodes.current.open = node;
      measure();
    },
    [measure],
  );
  // A layout's spot reports before this frame's own box is ready the first time; measured again once it is.
  useLayoutEffect(measure);
  // As the edge slides, the layout it's leaving fades out and the new one fades in, the fold button passing between them.
  const fades = useMemo(() => {
    const at = (open: number, shut: number) => size.interpolate({ inputRange: [RAIL_SLIM, RAIL], outputRange: [shut, open], extrapolate: 'clamp' });
    return folded ? { coming: at(0, 1), going: at(1, 0) } : { coming: at(1, 0), going: at(0, 1) };
  }, [size, folded]);
  return (
    <Animated.View testID={testID} style={[style, styles.frame, { width: reduce ? width : size }, moving && styles.moving]}>
      <View ref={inner} style={[styles.inner, { width }]}>
        {/* First, so the keyboard comes to it before the places, as it sits above them. */}
        <FoldButton folded={folded} size={size} spots={spots} />
        {leaving ? (
          <Animated.View aria-hidden pointerEvents="none" style={[styles.leaving, { width: folded ? RAIL : RAIL_SLIM, opacity: fades.going }]}>
            {leaving}
          </Animated.View>
        ) : null}
        <Animated.View style={[styles.inner, { opacity: fades.coming }]}>
          <FoldSpotsContext.Provider value={place}>{children}</FoldSpotsContext.Provider>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

/**
 * Where the fold button goes in a layout of the rail. Open (`folded`
 * false), on a line of its own under the header, on the left, its glyph
 * right over the places' icons, so it stays in the icons' column open or
 * folded (Material 3's rail keeps its menu button there); `from` is how far
 * in from the rail's edge the line's parent already sits. Folded, wherever
 * the layout puts it, over the icons. It only holds the button's room: the
 * one button (`FoldButton`) is drawn over it, so it can move from one
 * layout's spot to the other's as the rail folds.
 */
export function FoldSpot({ folded, from = 0 }: { folded: boolean; from?: number }) {
  const place = useContext(FoldSpotsContext);
  const box = useRef<HostInstance>(null);
  // After every change, before the browser paints: a house name on two lines moves it down.
  useLayoutEffect(() => {
    place?.(folded, box.current);
    // Gone with its layout: the rail keeps where it was, and measures it no more.
    return () => place?.(folded, null);
  });
  const spot = <View ref={box} style={styles.spot} onLayout={Platform.OS === 'web' ? undefined : () => place?.(folded, box.current)} />;
  return folded ? spot : <View style={[styles.foldLine, { paddingLeft: FOLD_IN - from }]}>{spot}</View>;
}

/**
 * Where `node` sits inside `frame`, handed to `then`: on the web straight
 * away, from the boxes' own offsets (which a slide's transform doesn't
 * move); elsewhere once its layout has been worked out.
 */
function measureIn(node: HostInstance | null | undefined, frame: HostInstance | null, then: (spot: Spot) => void) {
  if (!node || !frame) return;
  if (Platform.OS === 'web') {
    const target = frame as unknown as HTMLElement;
    let el = node as unknown as HTMLElement | null;
    let x = 0;
    let y = 0;
    while (el && el !== target) {
      x += el.offsetLeft;
      y += el.offsetTop;
      el = el.offsetParent as HTMLElement | null;
    }
    if (el === target) then({ x, y });
    return;
  }
  node.measureLayout(frame, (x, y) => then({ x, y }));
}

/**
 * Folds the side bar to its icons, or unfolds it to their names; Ctrl B
 * (⌘B on a Mac) does the same. One button for both layouts, drawn over the
 * spot each gives it (`FoldSpot`). Open, it's as wide as Search under it:
 * its icon over the places' icons, then "Fold" and its keys at its end, as
 * Search shows Ctrl K, in Search's quieter ink. Folded, it's the icon
 * alone, its name and keys in its tooltip, as the rail's other icon buttons
 * are. As the rail's edge slides it moves from one spot to the other and
 * shrinks or grows with it, its words fading out over the first half of a
 * fold and back in over the last half of an unfold; with reduced motion
 * it's simply where the rail now has it. Being one button, the keyboard
 * stays on it.
 */
function FoldButton({ folded, size, spots }: { folded: boolean; size: Animated.Value; spots: Spots }) {
  const words = useWords();
  const { colors, type } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const box = useRef<HostInstance>(null);
  const keys = words('common.keys.ctrlB', { mac: onMac() ? 'yes' : 'no' });
  const label = words(folded ? 'common.shell.unfold' : 'common.shell.fold');
  const tooltip = useTooltip(label, { on: folded, box, hovered: setHovered, pressed: setPressed, keys });
  const motion = useMemo(() => foldMotion(size, spots), [size, spots]);
  const lit = hovered || pressed;
  // Folded, an icon alone with no fill fades its glyph under the mouse; open, with its words, it washes as a ghost button does.
  const ink = folded ? (lit ? withAlpha(colors.foreground, ICON_PRESS_FADE) : colors.foreground) : colors.mutedForeground;
  const Icon = folded ? PanelLeftOpenIcon : PanelLeftCloseIcon;
  return (
    <Animated.View style={[styles.foldAt, motion.place, !motion.known && styles.unplaced]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        aria-expanded={!folded}
        onPress={() => foldRail(!folded)}
        {...tooltip.handlers}
        {...(Platform.OS === 'web' ? ({ dataSet: RING_EDGE } as object) : {})}
        ref={box}
        testID="rail-fold"
        style={StyleSheet.flatten([styles.fold, { backgroundColor: lit && !folded ? pressTint(colors) : 'transparent' }])}
      >
        <View style={styles.foldIcon}>
          <Icon size={ICON_ONLY} color={ink} aria-hidden />
        </View>
        <Animated.View aria-hidden style={[styles.foldWords, { opacity: motion.words }]}>
          <Text numberOfLines={1} style={[type.body, styles.foldLabel, { color: colors.mutedForeground }]}>
            {words('common.shell.foldShort')}
          </Text>
          <Kbd>{keys}</Kbd>
        </Animated.View>
        {tooltip.tip}
      </Pressable>
    </Animated.View>
  );
}

/**
 * The fold button's place, width and words at each width the rail passes
 * through: at RAIL_SLIM where the folded layout has it, a TAP square; at
 * RAIL where the open layout has it, as wide as Search. Not `known` until a
 * layout has said where it goes (before the first paint on the web).
 */
function foldMotion(size: Animated.Value, spots: Spots) {
  const corner = { x: 0, y: 0 };
  const open = spots.open ?? spots.folded ?? corner;
  const shut = spots.folded ?? spots.open ?? corner;
  const between = (from: number, to: number) => size.interpolate({ inputRange: [RAIL_SLIM, RAIL], outputRange: [from, to], extrapolate: 'clamp' });
  return {
    known: open !== corner,
    place: { left: between(shut.x, open.x), top: between(shut.y, open.y), width: between(TAP, RAIL - 2 * FOLD_IN) },
    words: size.interpolate({ inputRange: [RAIL_SLIM, (RAIL_SLIM + RAIL) / 2, RAIL], outputRange: [0, 0, 1], extrapolate: 'clamp' }),
  };
}

/**
 * A place's icon on the tabs and the rail, in the hi-vis pill when it's the
 * current one: ink on amber (amber's one job besides the primary button),
 * else `ink`. The pill is there either way, clear when not current, so
 * nothing moves when the place changes. Under its name (a phone's tab, the
 * folded rail) it's PLACE_PILL wide, with Today's count over the icon's
 * corner; beside its name on the open rail (`beside`) it's PLACE_PILL_BESIDE,
 * reaching out past the icon to Search's edge, so the icon stays where it was.
 */
export function PlaceIcon({
  icon: Icon,
  on,
  ink,
  size = PLACE_ICON,
  beside = false,
  badge = 0,
  stroke,
}: {
  icon: LucideIcon;
  on: boolean;
  ink: string;
  size?: number;
  beside?: boolean;
  badge?: number;
  /** The icon's line, where it isn't lucide's own (the house's tabs draw theirs as the mark's J). */
  stroke?: object;
}) {
  const { colors } = useTheme();
  return (
    <View testID={on ? 'place-pill' : undefined} style={[beside ? styles.besidePill : styles.pill, on && { backgroundColor: colors.hivis }]}>
      <Icon size={size} color={on ? colors.onHivis : ink} strokeWidth={2.5} {...stroke} aria-hidden />
      {badge > 0 ? (
        <View style={styles.badge}>
          <CountBadge count={badge} ring />
        </View>
      ) : null}
    </View>
  );
}

/**
 * One place on the folded rail: its icon with its name under it, as a
 * phone's tab shows it, the current one's icon in the hi-vis pill and its
 * name in ink; a count over the icon, as the phone's Today tab has.
 * `small` is a page under its tab on the owner's rail: its name alone, in
 * the tab label's size, bold only when it's the one open. Whatever a `Link`
 * hands a Pressable (`asChild`), or a tab's own press, comes through.
 */
export function SlimPlace({
  icon,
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
      {icon ? <PlaceIcon icon={icon} on={on} ink={ink} badge={badge} stroke={stroke} /> : null}
      <Text numberOfLines={2} style={[type.tabLabel, styles.words, { color: ink }, small && !on && styles.quiet]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Over the page beside it, so a tooltip can run past its edge; its edge cuts off what it holds only while it slides.
  frame: { zIndex: 1 },
  // The open line: the button's square reaches above and below it, so the room either side of its glyph is the rail's usual gap.
  foldLine: { alignItems: 'flex-start', marginVertical: -SPACE.md },
  spot: { width: TAP, height: TAP },
  // Over the layout under it, whose own boxes would otherwise take the mouse.
  foldAt: { position: 'absolute', height: TAP, zIndex: 1 },
  unplaced: { opacity: 0 },
  fold: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: RADIUS },
  foldIcon: { width: TAP, alignItems: 'center' },
  // Its words cut off at its edge as it shrinks, its keys last.
  foldWords: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: SPACE.md, overflow: 'hidden', paddingRight: SPACE.md },
  foldLabel: { flex: 1, minWidth: 0, fontFamily: FONT.bold },
  moving: { overflow: 'hidden' },
  inner: { flexGrow: 1 },
  // The layout it's leaving, at its own width, under the new one until the edge comes to rest.
  leaving: { position: 'absolute', top: 0, left: 0, bottom: 0 },
  // A phone's tab is TAB tall: the folded rail's places are the same.
  place: { minHeight: TAB, alignItems: 'center', justifyContent: 'center', gap: SPACE.xs, paddingHorizontal: SPACE.xs },
  small: { minHeight: TAP, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACE.xs },
  words: { textAlign: 'center' },
  // A page under its tab that isn't open: in the body's weight, so the open one stands out as the open rail's does.
  quiet: { fontFamily: FONT.regular },
  pill: { width: PLACE_PILL, height: PILL_TALL, borderRadius: PILL_TALL / 2, alignItems: 'center', justifyContent: 'center' },
  // Its left edge reaches out past the icon by as much as its right does, so the icon keeps its place in the row.
  besidePill: {
    width: PLACE_PILL_BESIDE,
    height: PILL_TALL,
    borderRadius: PILL_TALL / 2,
    marginLeft: -(PLACE_PILL_BESIDE - PLACE_ICON) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Today's count over the icon's top right corner.
  badge: { position: 'absolute', top: (PILL_TALL - PLACE_ICON) / 2 - 7, left: (PLACE_PILL - PLACE_ICON) / 2 + 14 },
});
