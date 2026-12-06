import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { SLIDE } from '@/theme';

const rooms = new Set<() => void>();

/** A page that measures itself (`Screen`) hears here when a panel beside it has taken or given back its room. */
export function onRoomChange(listener: () => void): () => void {
  rooms.add(listener);
  return () => void rooms.delete(listener);
}

/** Tells every page that measures itself that the room beside it has changed: a panel or the rail has moved. */
export function roomChanged(): void {
  rooms.forEach((listener) => listener());
}

/**
 * A panel docked down the window's right edge on a laptop (the chat with
 * Jonz, the owner's chat, a John's details), `width` wide. Opening, it
 * slides in from the window's edge over SLIDE ms and pushes the page over
 * as it comes; closing, it draws the page back as it goes. A page in two
 * columns keeps them while its main column has a small phone's width
 * (`Screen`), so on most laptops nothing on the page moves to a new place;
 * on a narrower window the page goes to one column as the panel passes that
 * point. With reduced motion it's simply there, or gone.
 *
 * A `keep` panel stays drawn, hidden, once closed, so what it holds keeps
 * its place (the owner's chat); any other is put away once it has slid off.
 */
export function SlidePanel({
  open,
  width,
  style,
  testID,
  keep = false,
  children,
}: {
  open: boolean;
  width: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  keep?: boolean;
  children: ReactNode;
}) {
  const reduce = useReduceMotion();
  // Whether it's drawn: from the moment it opens until it has slid off.
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  if (!open && shown && reduce) setShown(false);
  // From nothing, so a panel that's open when it's first drawn slides in too.
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) {
      progress.setValue(open ? 1 : 0);
      return;
    }
    const run = Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: SLIDE,
      easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: false,
    });
    run.start(({ finished }) => {
      if (!finished) return;
      if (!open) setShown(false);
      roomChanged();
    });
    return () => run.stop();
  }, [open, reduce, progress]);
  // With nothing moving, the page measures itself in the same frame its room changes, so it never paints a frame laid
  // out for the old room.
  useLayoutEffect(() => {
    if (reduce) roomChanged();
  }, [open, reduce]);
  if (!shown && !keep) return null;
  return (
    <Animated.View
      testID={testID && `${testID}-room`}
      style={[
        styles.slot,
        { width: reduce ? (open ? width : 0) : progress.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) },
        !shown && styles.gone,
      ]}
    >
      <View testID={testID} style={[style, styles.panel, { width }]}>
        {children}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // The panel's room beside the page, growing as it slides in; what's past the window's edge isn't drawn.
  slot: { overflow: 'hidden' },
  // Anchored to the room's leading edge, so it comes in from the window's edge with the page's edge.
  panel: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  gone: { display: 'none' },
});
