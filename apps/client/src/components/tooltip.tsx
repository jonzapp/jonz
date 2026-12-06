import { withAlpha } from '@app/core';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, View, type HostInstance } from 'react-native';

import { measureBox } from '@/components/measure-box';
import { floatShadow, FONT, MARK_RADIUS, SPACE, useTheme } from '@/theme';

/** How long the mouse rests on an icon before its name shows. */
export const TIP_DELAY = 500;

/** The keys after the name are the label's own colour this much fainter, so the name reads first. */
const KEYS_FADE = 0.7;

/** Which way the label runs from the control's edge: from its left (`start`) or back from its right (`end`). */
type Side = 'start' | 'end';

/** What a control with a tooltip hands it: its box, and its own hover and press state to keep. */
export interface TipControl {
  on: boolean;
  box: RefObject<HostInstance | null>;
  hovered: (on: boolean) => void;
  pressed: (on: boolean) => void;
  /** The keys that do the same, after the name (Ctrl B). */
  keys?: string;
}

/**
 * A Tooltip (shadcn's): an icon-only control's name in a small ink label
 * under it, once the mouse has rested on it for TIP_DELAY or straight away
 * when the keyboard lands on it. On the web only, where there's a mouse and
 * a keyboard: a phone's screen reader already says the name, and a finger
 * has no hover. The label runs toward the middle of the window, so it never
 * runs off the side. It's aria-hidden, so a screen reader hears the name
 * once. Keys that do the same follow the name, lighter, as shadcn's
 * sidebar tip shows its own. Leaving, pressing or tabbing away puts it away. `on` is false for a
 * control that shows its words. Gives the control's press, hover and focus
 * handlers, and the label to draw inside it.
 */
export function useTooltip(label: string, control: TipControl) {
  const { on, box, hovered, pressed, keys } = control;
  const win = useWindowDimensions();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [side, setSide] = useState<Side | null>(null);
  const live = on && Platform.OS === 'web';
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  useEffect(() => {
    if (live) listen();
  }, [live]);
  const show = () => measureBox(box, ({ x, width }) => setSide(x + width / 2 > win.width / 2 ? 'end' : 'start'));
  const hide = () => {
    stop();
    setSide(null);
  };
  const handlers = {
    onPressIn: () => {
      pressed(true);
      hide();
    },
    onPressOut: () => pressed(false),
    onHoverIn: () => {
      hovered(true);
      if (!live || !tipInput.movedSincePress) return;
      stop();
      timer.current = setTimeout(show, TIP_DELAY);
    },
    onHoverOut: () => {
      hovered(false);
      hide();
    },
    onFocus: (event: unknown) => {
      if (live && fromKeyboard(event)) show();
    },
    onBlur: hide,
  };
  return { handlers, tip: side ? <Tip text={label} keys={keys} side={side} /> : null };
}

/**
 * What the person did last, as a tooltip needs it: whether it was a key
 * (focus the app moves after a click or a tap, a panel opening onto its
 * close button, shows no label even where the browser counts it as
 * :focus-visible), and whether the mouse has moved since the last click (a
 * control that comes up under a resting pointer shows no label until it
 * does). The window's own key, pointer and move events feed it on the web.
 */
export const tipInput = {
  keyedLast: false,
  movedSincePress: true,
  key() {
    tipInput.keyedLast = true;
  },
  press() {
    tipInput.keyedLast = false;
    tipInput.movedSincePress = false;
  },
  move(dx: number, dy: number) {
    if (dx || dy) tipInput.movedSincePress = true;
  },
};

let listening = false;
/** Starts feeding tipInput from the window, once, where there is one to listen to. */
function listen() {
  if (listening || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  listening = true;
  window.addEventListener('keydown', tipInput.key, true);
  window.addEventListener('pointerdown', tipInput.press, true);
  window.addEventListener('pointermove', (event) => tipInput.move(event.movementX, event.movementY), true);
}

/** Whether focus came from the keyboard (the browser's :focus-visible, after a key), not a click. */
function fromKeyboard(event: unknown): boolean {
  if (!tipInput.keyedLast) return false;
  const target = (event as { nativeEvent?: { target?: { matches?: (query: string) => boolean } } }).nativeEvent?.target;
  try {
    return target?.matches?.(':focus-visible') === true;
  } catch {
    return false;
  }
}

/** The label: the name in bold on ink, lifted as floating things are, under the control. */
function Tip({ text, keys, side }: { text: string; keys?: string; side: Side }) {
  const { colors, scheme, type } = useTheme();
  return (
    <View
      aria-hidden
      pointerEvents="none"
      testID="tooltip"
      style={[styles.tip, side === 'end' ? styles.end : styles.start, { backgroundColor: colors.foreground, boxShadow: floatShadow(colors, scheme) }]}
    >
      <Text numberOfLines={1} style={[type.meta, styles.words, { color: colors.background }]}>
        {text}
      </Text>
      {keys ? (
        <Text numberOfLines={1} style={[type.meta, styles.keys, { color: withAlpha(colors.background, KEYS_FADE) }]}>
          {keys}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tip: {
    position: 'absolute',
    top: '100%',
    marginTop: SPACE.xs,
    paddingHorizontal: SPACE.sm,
    paddingVertical: SPACE.xs / 2,
    borderRadius: MARK_RADIUS * 2,
    zIndex: 10,
    flexDirection: 'row',
    gap: SPACE.sm,
  },
  start: { left: 0 },
  end: { right: 0 },
  words: { fontFamily: FONT.bold },
  keys: { fontFamily: FONT.regular },
});
