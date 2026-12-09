import { withAlpha } from '@app/core';
import { Link, type Href } from 'expo-router';
import { CheckIcon, ChevronRightIcon, type LucideIcon } from 'lucide-react-native';
import { isValidElement, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { RING_ROW, RING_ROW_HOLDER } from '@/components/focus-rings';
import { Chip, StatusMark } from '@/components/status-mark';
import { Hairline, useRowInset } from '@/components/group';
import { HazardTape } from '@/components/hazard-tape';
import { KindMeta, LidBar } from '@/components/lid';
import { Body, Meta, RowTitle } from '@/components/text';
import { HAIR, LEADING, MARK_GAP, pressTint, ROW_GAP, ROW_MIN, SPACE, TABULAR, TAP, useTheme } from '@/theme';

/** A row with a meta line comes out this tall; one without, ROW_MIN. */
const TWO_LINES = 64;

/**
 * The narrowest the words may be beside a trailing chip. Narrower (a small
 * phone, a thin column), the chip moves under the meta line, starting where
 * the words start, so they get the row's whole width.
 */
const WORDS_MIN = 152;

/**
 * Whether a slot holds its own control (a TickBox, a TextButton, a
 * toggle), which keeps it out of the row's press target. A guess from the
 * element's own props; a wrapper that takes none of these says so with
 * Row's `leadingControl` or `trailingControl`.
 */
function looksLikeControl(node: ReactNode): boolean {
  if (!isValidElement<Record<string, unknown>>(node)) return false;
  const { onPress, href, onValueChange, onChange } = node.props;
  return onPress != null || href != null || onValueChange != null || onChange != null;
}

interface RowProps {
  title: string;
  /**
   * The title as a sentence in Body with runs of its own (a Wall row's, its
   * names and Johns in bold), in place of the bold title. `title` is still
   * what it says.
   */
  sentence?: ReactNode;
  /** One line under the title, truncated: a string, or Meta text with spans of its own. */
  meta?: ReactNode;
  /** A John's kind's colour (`other` for no kind), where the line doesn't name it: its lid bar leads the meta line. */
  lid?: string;
  /**
   * A John's kind, named: its name ('' for none) on a `KindTag` of its
   * colour leads the meta line, and `meta` (a string) is the rest.
   */
  kind?: { name: string; lid: string; before?: string };
  leading?: ReactNode;
  /** One thing: a value (a string is set as Body), a StatusMark, or a TextButton. */
  trailing?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  href?: Href;
  /** Pushes a page: a muted chevron at the end. */
  chevron?: boolean;
  /** `hivis`, a faint amber, behind a Wall flag still open. No other row is filled: yours, a chosen one and the open one say so in their words, a tick or an ink edge. */
  tint?: 'hivis';
  /** The one the keys will open (a search's suggestion under the arrows): the same wash as the mouse over it. */
  lit?: boolean;
  /** The 4pt hazard-tape edge of an overdue or missed John: the only coloured edge in the app. */
  hazardEdge?: boolean;
  /** `hazard` sets the title in hazard: a destructive row (Leave, Remove), on the card colour only. */
  tone?: 'ink' | 'hazard';
  disabled?: boolean;
  /** One of several to choose from: a radio, checked when chosen. Needs `onPress`; the caller shows the tick (no fill). */
  selected?: boolean;
  /** The one of a list that's open beside it on a laptop: an ink edge, no fill, `aria-current`. */
  current?: boolean;
  /** How many lines the title may take before it's cut short: 2 for a John's name or a sentence (a Wall row). */
  titleLines?: 1 | 2 | 3 | 6;
  /** How many lines a meta string may take before it's cut short: 2 unless said. */
  metaLines?: 1 | 2 | 3 | 6;
  /**
   * Line everything up on the first line of words rather than the row's
   * middle: the leading slot at the top, the words' first line on its
   * centre, and the trailing item (set to the first line's height) level
   * with it. For a row whose words may take two lines and grow (a Wall row).
   */
  top?: boolean;
  /** Fixed columns between the words and the trailing item, part of the row's press target: Week's table on a laptop. */
  cells?: ReactNode;
  /** `leading` is a control of its own (kept out of the row's press target). Guessed from its props when left out. */
  leadingControl?: boolean;
  /** `trailing` is a control of its own (a toggle, a reaction). Guessed from its props when left out. */
  trailingControl?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}

/**
 * The one row, everywhere: a 32pt leading slot (a tick box, an avatar or
 * an icon), a one-line title (two where a name or a sentence must show whole,
 * as a John's or on the Wall: `titleLines`), a meta line that wraps onto a
 * second rather than being cut short (`metaLines={1}` only where a table's
 * rows must keep one height), and one trailing item (a value, a chip or a
 * text button), 56 tall, 64 with a meta line, taller when it wraps. A value in words takes what it needs, up
 * to about 60% of the row, and wraps onto a second line past that, so it
 * never squeezes the title out. With `onPress` or `href` it is a button or a link a whole
 * thumb tall, `chevron` when it pushes a page. `selected` (true or false)
 * makes it one of several to choose from, a radio (`aria-checked`), the
 * chosen one with a tick the caller gives it; put the rows in a radiogroup.
 * `current` marks the one open beside its list on a laptop with an ink edge,
 * as a chosen row of an owner's table is. No row is filled to stand out: a
 * fill would run past the inset hairlines (Highlighted rows B, 5 Dec). A `leading` or
 * `trailing` element that has its own `onPress`, `href`, `onChange` or
 * `onValueChange` is its own control and sits beside the row's press target,
 * never inside it; `leadingControl` / `trailingControl` say so outright for
 * a component that takes none of those. `cells` are columns of their own
 * before the trailing item, for a row in a table. In a Group (or a card's
 * CardRows) it draws the hairline above itself from the leading edge.
 */
export function Row({
  title,
  sentence,
  meta,
  lid,
  kind,
  leading,
  trailing,
  onPress,
  onLongPress,
  href,
  chevron = false,
  tint,
  lit = false,
  hazardEdge = false,
  tone = 'ink',
  disabled = false,
  selected,
  current = false,
  titleLines = 1,
  metaLines = 2,
  top = false,
  cells,
  leadingControl,
  trailingControl,
  testID,
  accessibilityLabel,
}: RowProps) {
  const { colors, scheme, type } = useTheme();
  const inset = useRowInset();
  const [pressed, setPressed] = useState(false);
  // The mouse over a row you can open, on a laptop: the same wash as a press.
  const [hovered, setHovered] = useState(false);
  const pressable = onPress != null || onLongPress != null || href != null;
  const leadingOutside = pressable && (leadingControl ?? looksLikeControl(leading));
  const trailingOutside = pressable && (trailingControl ?? looksLikeControl(trailing));
  const hasMeta = (meta != null && meta !== '') || lid != null || !!kind?.name;

  const leadingSlot = leading != null ? <View style={styles.leading}>{leading}</View> : null;
  // On a top-lined row, how far the words' first line sits below the slot's top, to share its centre.
  const firstLine = top ? (LEADING - (sentence != null ? type.body.lineHeight! : type.rowTitle.lineHeight!)) / 2 : 0;
  const trailingValue =
    trailing == null ? null : typeof trailing === 'string' || typeof trailing === 'number' ? (
      <Body numberOfLines={2} style={styles.value}>
        {trailing}
      </Body>
    ) : (
      trailing
    );
  const trailingItem = top && trailingValue != null ? <View style={{ paddingTop: firstLine }}>{trailingValue}</View> : trailingValue;
  // A chip (a John's Due soon or Overdue, never a value, a control or a table's cells) moves under the words when
  // they'd be too thin beside it, and back once there's room again.
  const canDrop = cells == null && isValidElement(trailing) && (trailing.type === Chip || trailing.type === StatusMark);
  const [dropped, setDropped] = useState(false);
  const trailingWide = useRef(0);
  const onWordsWidth = canDrop
    ? (width: number) => {
        if (!dropped && width < WORDS_MIN) setDropped(true);
        else if (dropped && trailingWide.current > 0 && width - trailingWide.current - ROW_GAP >= WORDS_MIN) setDropped(false);
      }
    : undefined;
  const besideItem = !canDrop ? (
    trailingItem
  ) : dropped ? null : (
    <View onLayout={(event) => (trailingWide.current = event.nativeEvent.layout.width)}>{trailingItem}</View>
  );

  const inside = (
    <>
      {leadingOutside ? null : leadingSlot}
      <RowWords
        title={title}
        sentence={sentence}
        meta={meta}
        lid={lid}
        kind={kind}
        tone={tone}
        lines={{ title: titleLines, meta: metaLines }}
        dropBy={firstLine}
        below={canDrop && dropped ? trailingValue : null}
        onWidth={onWordsWidth}
      />
      {cells}
      {trailingOutside ? null : besideItem}
      {chevron ? <ChevronRightIcon size={20} color={colors.mutedForeground} aria-hidden /> : null}
    </>
  );

  const target = [styles.target, top && styles.topped];
  const body = pressable ? (
    <RowTarget
      press={{ onPress, onLongPress, href, disabled, selected, current, accessibilityLabel }}
      onPressed={setPressed}
      onHovered={setHovered}
      // One flat object: Link's asChild spreads the style, dropping an array.
      style={StyleSheet.flatten([target, disabled && styles.disabled])}
    >
      {inside}
    </RowTarget>
  ) : (
    <View style={target}>{inside}</View>
  );

  return (
    <View
      testID={testID}
      // The keyboard's focus ring, drawn inside the row's edges (components/focus-rings.tsx).
      {...(pressable && Platform.OS === 'web' ? ({ dataSet: RING_ROW_HOLDER } as object) : {})}
      style={[
        styles.row,
        top && styles.topped,
        { minHeight: hasMeta ? TWO_LINES : ROW_MIN, paddingHorizontal: inset },
        tint === 'hivis' && { backgroundColor: withAlpha(colors.hivis, scheme === 'dark' ? 0.12 : 0.16) },
      ]}
    >
      {pressed || lit || (hovered && !disabled) ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: pressTint(colors) }]} testID={testID ? `${testID}-tint` : undefined} />
      ) : null}
      <Hairline />
      {current ? <View aria-hidden pointerEvents="none" style={[styles.current, { backgroundColor: colors.foreground }]} /> : null}
      {hazardEdge ? (
        <View aria-hidden pointerEvents="none" style={styles.edge}>
          <HazardTape tone="hazard" width={4} height="100%" />
        </View>
      ) : null}
      {leadingOutside ? leadingSlot : null}
      {body}
      {trailingOutside ? trailingItem : null}
    </View>
  );
}

/** A row's words: its title (or sentence) over its meta line, the kind's tag or the lid's bar leading the meta. */
function RowWords({
  title,
  sentence,
  meta,
  lid,
  kind,
  tone,
  lines,
  dropBy,
  below,
  onWidth,
}: Pick<RowProps, 'title' | 'sentence' | 'meta' | 'lid' | 'kind' | 'tone'> & {
  lines: { title: 1 | 2 | 3 | 6; meta: 1 | 2 | 3 | 6 };
  dropBy: number;
  /** The trailing chip, when it has moved under the meta line. */
  below?: ReactNode;
  onWidth?: (width: number) => void;
}) {
  const { colors } = useTheme();
  const hasMeta = (meta != null && meta !== '') || lid != null || !!kind?.name;
  return (
    <View onLayout={onWidth ? (event) => onWidth(event.nativeEvent.layout.width) : undefined} style={[styles.words, dropBy > 0 && { paddingTop: dropBy }]}>
      {sentence != null ? (
        <Body numberOfLines={lines.title}>{sentence}</Body>
      ) : (
        <RowTitle numberOfLines={lines.title} style={tone === 'hazard' ? { color: colors.hazard } : undefined}>
          {title}
        </RowTitle>
      )}
      {hasMeta ? (
        <View style={styles.metaLine}>
          {/* The dot stays on the meta's first line. */}
          {lid != null ? (
            <View style={styles.lid}>
              <LidBar lid={lid} />
            </View>
          ) : null}
          <View style={styles.metaText}>
            {kind ? (
              <KindMeta before={kind.before} kind={kind.name} lid={kind.lid} rest={typeof meta === 'string' ? meta : ''} numberOfLines={lines.meta} />
            ) : typeof meta === 'string' || typeof meta === 'number' ? (
              <Meta numberOfLines={lines.meta}>{meta}</Meta>
            ) : (
              meta
            )}
          </View>
        </View>
      ) : null}
      {below != null ? <View style={styles.below} testID="row-chip-under">{below}</View> : null}
    </View>
  );
}

/** A row's press target: a button, a radio when it's one of several, or a link with `href`. */
function RowTarget({
  press,
  onPressed,
  onHovered,
  style,
  children,
}: {
  press: Pick<RowProps, 'onPress' | 'onLongPress' | 'href' | 'disabled' | 'selected' | 'current' | 'accessibilityLabel'>;
  onPressed: (pressed: boolean) => void;
  onHovered: (hovered: boolean) => void;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { href, selected } = press;
  const target = (
    <Pressable
      accessibilityRole={selected != null ? 'radio' : href != null ? 'link' : 'button'}
      accessibilityLabel={press.accessibilityLabel}
      aria-checked={selected}
      aria-current={press.current || undefined}
      aria-disabled={press.disabled}
      disabled={press.disabled}
      onPress={press.onPress}
      onLongPress={press.onLongPress}
      onPressIn={() => onPressed(true)}
      onPressOut={() => onPressed(false)}
      onHoverIn={() => onHovered(true)}
      onHoverOut={() => onHovered(false)}
      {...(Platform.OS === 'web' ? ({ dataSet: RING_ROW } as object) : {})}
      style={style}
    >
      {children}
    </Pressable>
  );
  if (href == null) return target;
  return (
    <Link href={href} asChild>
      {target}
    </Link>
  );
}

/**
 * The tick that says which of several rows is chosen, as a Select's list
 * does: ink, at the trailing end, or an empty slot as wide so the others'
 * values line up. A chosen row has no fill.
 */
export function RowTick({ on }: { on: boolean }) {
  const { colors } = useTheme();
  return on ? <CheckIcon size={20} color={colors.foreground} aria-hidden testID="row-tick" /> : <View style={styles.noTick} />;
}

/** A row's leading icon: 24pt ink, centred in the 32pt slot, silent to a screen reader. */
export function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  const { colors } = useTheme();
  return <Icon size={24} color={colors.foreground} aria-hidden />;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: ROW_GAP },
  target: {
    flex: 1,
    minWidth: 0,
    minHeight: TAP,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: ROW_GAP,
    paddingVertical: SPACE.sm,
  },
  disabled: { opacity: 0.5 },
  topped: { alignItems: 'flex-start' },
  leading: { width: LEADING, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, minWidth: 0, gap: HAIR },
  metaLine: { flexDirection: 'row', alignItems: 'flex-start', gap: MARK_GAP },
  // As tall as Meta's line, so the dot sits in the middle of the first one.
  lid: { height: 20, justifyContent: 'center' },
  metaText: { flexShrink: 1, minWidth: 0 },
  below: { alignSelf: 'flex-start', marginTop: SPACE.xs },
  value: { flexShrink: 1, maxWidth: '60%', textAlign: 'right', ...TABULAR },
  edge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  noTick: { width: 20 },
  // The open one's ink edge, as on a chosen row of an owner's table.
  current: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
});
