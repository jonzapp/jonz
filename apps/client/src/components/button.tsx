import { withAlpha, type BinNightScheme } from '@app/core';
import { Link, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, type HostInstance } from 'react-native';

import { useRowFit } from '@/components/button-row';
import { useWaitShown } from '@/hooks/use-wait-shown';
import { RING_EDGE } from '@/components/focus-rings';
import { useTooltip } from '@/components/tooltip';
import { ICON, ICON_ONLY, ICON_PRESS_FADE, pressTint, RADIUS, SPACE, TAP, useTheme } from '@/theme';

type Variant = 'primary' | 'outline' | 'ghost' | 'hazard';

/** A lucide icon, or anything drawn the same way (Google's mark). */
export type ButtonIcon = ComponentType<{ size?: number; color?: string; 'aria-hidden'?: boolean }>;

/**
 * A button at least a thumb tall, its label in RowTitle. `primary` wears
 * hi-vis amber: the one thing to do on a screen, at most one per screen.
 * `outline` is the secondary one, edged in muted ink. `ghost` has no edge.
 * `hazard` is for a choice that strikes something out: an outline edged in
 * hazard with a hazard icon and the words in ink, never a fill, so it reads
 * on the pavement too. `chosen` (true or false) makes it one of a pair you
 * pick from, such as the vote: the chosen one gets an ink edge on the tint,
 * never amber, and says so (`aria-pressed` on the web, `aria-selected`
 * elsewhere). With `href` it is a link dressed as a button (an anchor on
 * the web). `iconOnly` shows just the icon, square, and `label` still names
 * it for screen readers, and on the web as a Tooltip under it; with no fill
 * of its own, under a finger or the mouse it gets no wash behind it, only
 * its glyph fainter (ICON_PRESS_FADE), so nothing is filled to stand out. `iconAfter` puts the icon after the words, for a
 * way on (a chevron pointing forward). `spoken` is what a screen reader hears instead of
 * the label, when the label leans on the row beside it. `expanded` says a
 * panel or menu it opens is open (`aria-expanded`). `ink` recolours a ghost
 * button's icon and words for a coloured band (a notice), from the theme.
 * Inside a `ButtonRow` it takes an equal share of the line, or the full
 * width when the row stacks or it is on its own; its words wrap rather
 * than get cut. Screens never restyle a button: a `ButtonRow` places every
 * one, alone or together (the lint rule `jonz/button-in-row`).
 *
 * `busy` is for after a tap, while the server answers (docs/style/states.md,
 * "Waiting"): a spinner takes the icon's place, the words become
 * `busyLabel` (what is happening: "Marking done", "Leaving"), it keeps its
 * colour rather than going pale, and it can't be pressed again. The other
 * buttons in its row go pale until it's done. A screen reader hears that
 * it's busy. Never `disabled` for a wait: that reads as switched off
 * (the lint rule `jonz/busy-not-disabled`).
 */
export function Button({
  label,
  onPress,
  href,
  variant = 'primary',
  icon: Icon,
  disabled = false,
  iconOnly = false,
  iconAfter = false,
  chosen,
  spoken,
  expanded,
  ink,
  busy = false,
  busyLabel,
  hold,
  keys,
  testID,
}: {
  label: string;
  onPress?: () => void;
  href?: Href;
  variant?: Variant;
  icon?: ButtonIcon;
  disabled?: boolean;
  iconOnly?: boolean;
  /** The icon after the label rather than before it. */
  iconAfter?: boolean;
  /** One of a pair to pick from: whether this is the one picked. */
  chosen?: boolean;
  spoken?: string;
  /** For a button that opens a panel or menu: whether it's open. */
  expanded?: boolean;
  /** A ghost button's icon and words on a coloured band: a colour from the theme. */
  ink?: string;
  /** Waiting on the server after a tap: a spinner and `busyLabel`, its own colour, not pressable. */
  busy?: boolean;
  /** What a busy button says is happening: "Marking done", "Leaving", "Sending". */
  busyLabel?: string;
  /** Only a press held this long (ms) counts, not a tap: the kitchen board's way out, so a kid doesn't leave it by accident. */
  hold?: number;
  /** An icon-only button the keyboard also does: its keys after its name in the tooltip (Ctrl B). */
  keys?: string;
  testID?: string;
}) {
  const { colors, type } = useTheme();
  const [pressed, setPressed] = useState(false);
  // The mouse over it on a laptop: the same wash as a press, a little lighter on a filled one.
  const [hovered, setHovered] = useState(false);
  const row = useRowFit();
  const fit = row?.fit ?? null;
  // It can't be pressed again from the tap, but looks busy only after
  // WAIT_DELAY (and then for at least WAIT_MIN), so a fast answer never flashes.
  const showing = useWaitShown(busy);
  useRowBusy(busy, showing, row?.setBusy);
  // Pale: switched off, or waiting while another button in the row looks busy.
  const mine = busy || showing;
  const pale = disabled || (!mine && row?.busyShown === true);
  const off = pale || mine || row?.busy === true;
  const words = showing && busyLabel ? busyLabel : label;
  const look = lookOf(colors, { variant, chosen, ink });
  // A toggle's state: the web hears aria-pressed, which React Native lacks.
  const chosenState =
    chosen === undefined ? {} : Platform.OS === 'web' ? ({ 'aria-pressed': chosen } as object) : { 'aria-selected': chosen };
  const expandedState = expanded === undefined ? {} : ({ 'aria-expanded': expanded } as object);
  // For the layout checks (e2e/button-rules.ts): how the button was placed and its kind, as data-* on the web.
  // RING_EDGE: the keyboard's focus ring turns its edge (components/focus-rings.tsx).
  const placed =
    Platform.OS === 'web'
      ? ({ dataSet: { button: iconOnly ? 'icon' : (fit ?? 'loose'), variant: chosen === undefined ? variant : 'chosen', ...RING_EDGE } } as object)
      : {};
  const lit = (pressed || hovered) && !off;
  // An icon alone with no fill of its own fades its glyph rather than washing a square behind it.
  const faded = lit && iconOnly && look.background === 'transparent';
  const iconColor = faded ? withAlpha(look.icon, ICON_PRESS_FADE) : look.icon;
  // An icon-only button's name under it, for a mouse resting on it or the keyboard landing on it.
  const box = useRef<HostInstance>(null);
  const tooltip = useTooltip(words, { on: iconOnly, box, hovered: setHovered, pressed: setPressed, keys });

  const button = (
    <Pressable
      accessibilityRole={href ? 'link' : 'button'}
      aria-disabled={off}
      aria-busy={busy || showing}
      {...chosenState}
      {...expandedState}
      {...placed}
      accessibilityLabel={iconOnly ? words : showing ? undefined : spoken}
      disabled={off}
      onPress={hold ? undefined : onPress}
      onLongPress={hold ? onPress : undefined}
      delayLongPress={hold}
      {...tooltip.handlers}
      ref={box}
      testID={testID}
      // One flat object, not a function or an array: Link's asChild merges
      // styles by spreading them, which would drop either.
      style={StyleSheet.flatten([
        styles.button,
        iconOnly && styles.square,
        fit === 'share' && styles.share,
        fit === 'full' && styles.full,
        {
          backgroundColor: lit && look.background === 'transparent' && !faded ? pressTint(colors) : look.background,
          borderColor: look.edge,
          opacity: pale ? 0.5 : lit && look.background !== 'transparent' ? (pressed ? 0.85 : 0.92) : 1,
        },
      ])}
    >
      {showing ? (
        // The spinner in the icon's place (before the words, even for an icon after them).
        <ActivityIndicator size={iconOnly ? ICON_ONLY : ICON} color={look.icon} aria-hidden testID="button-busy" />
      ) : Icon && !iconAfter ? (
        <Icon size={iconOnly ? ICON_ONLY : ICON} color={iconColor} aria-hidden />
      ) : null}
      {iconOnly ? null : (
        <Text
          style={[type.rowTitle, styles.words, { color: look.ink }]}
          // Sharing a row, words on a second line mean the row should stack.
          onLayout={
            fit === 'share'
              ? (event) => {
                  if (event.nativeEvent.layout.height > (type.rowTitle.lineHeight ?? TAP) * 1.5) row?.wrapped();
                }
              : undefined
          }
        >
          {words}
        </Text>
      )}
      {Icon && iconAfter && !showing ? <Icon size={ICON} color={look.icon} aria-hidden /> : null}
      {tooltip.tip}
    </Pressable>
  );
  return href ? (
    <Link href={href} asChild>
      {button}
    </Link>
  ) : (
    button
  );
}

/** Tells the row a button is busy, so the others can't be pressed at once, and to go pale once it looks busy (`showing`). */
function useRowBusy(busy: boolean, showing: boolean, setRowBusy: ((busy: boolean, shown: boolean) => void) | undefined) {
  useEffect(() => {
    if (!busy || !setRowBusy) return;
    setRowBusy(true, false);
    return () => setRowBusy(false, false);
  }, [busy, setRowBusy]);
  useEffect(() => {
    if (!showing || !setRowBusy) return;
    setRowBusy(true, true);
    return () => setRowBusy(false, true);
  }, [showing, setRowBusy]);
}

/** A button's fill, words, edge and icon colours, from its variant; a chosen one's tint and ink edge; `ink` for a ghost on a coloured band. */
function lookOf(colors: BinNightScheme, { variant, chosen, ink }: { variant: Variant; chosen?: boolean; ink?: string }) {
  const base = chosen
    ? { background: colors.secondary, ink: colors.foreground, edge: colors.foreground, icon: colors.foreground }
    : {
        primary: { background: colors.hivis, ink: colors.onHivis, edge: colors.hivis, icon: colors.onHivis },
        outline: { background: 'transparent', ink: colors.foreground, edge: colors.mutedForeground, icon: colors.foreground },
        ghost: { background: 'transparent', ink: colors.foreground, edge: 'transparent', icon: colors.foreground },
        hazard: { background: 'transparent', ink: colors.foreground, edge: colors.hazard, icon: colors.hazard },
      }[variant];
  return ink ? { ...base, ink, icon: ink } : base;
}

const styles = StyleSheet.create({
  button: {
    minHeight: TAP,
    paddingHorizontal: SPACE.lg,
    borderRadius: RADIUS,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.sm,
  },
  square: { minWidth: TAP, paddingHorizontal: SPACE.md },
  // In a ButtonRow: an equal share of the line, as tall as the tallest.
  share: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, alignSelf: 'stretch' },
  // In a stacked ButtonRow: the row's whole width.
  full: { alignSelf: 'stretch' },
  // Words that don't fit wrap inside the button, centred, never cut.
  words: { flexShrink: 1, textAlign: 'center' },
});
