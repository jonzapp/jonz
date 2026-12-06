import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';

import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { DROP, GROW, RISE } from '@/theme';

/**
 * What moves, and how (docs/style/states.md, "Motion"): bars and a progress
 * fill grow into place the first time they show, as Apple's Fitness and
 * Health and Duolingo grow theirs; a menu drops in and a message rises; a
 * tick pops. Words and lists never move. Everything holds still when the
 * device asks for reduced motion. The chat and a John's panel slide in with
 * `SlidePanel`.
 */

/** One bar in a row of them grows over EACH ms. */
const EACH = 240;
/** A row's last bar starts growing by WAVE ms, however many there are. */
const WAVE = 320;
/** And at most STEP ms after the one before it. */
const STEP = 45;
/** A progress fill moves to a new part over CHANGE ms. */
const CHANGE = 300;
/** A tick pops into place over POP ms. */
const POP = 220;

/** 0 to 1 once, over `duration` ms, the first time a part shows; 1 from the start when nothing moves. */
export function useFirstShow(duration: number): Animated.Value {
  const reduce = useReduceMotion();
  const [value] = useState(() => new Animated.Value(reduce ? 1 : 0));
  useEffect(() => {
    if (reduce) {
      value.setValue(1);
      return;
    }
    const run = Animated.timing(value, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: false });
    run.start();
    return () => run.stop();
    // Once, when the part first shows (or at once, should reduced motion come on part way).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);
  return value;
}

/**
 * A row of `count` bars growing one after another, oldest first, the whole
 * row within about half a second (IBM Carbon's choreography): how long the
 * row takes, and where in that time each bar grows.
 */
export function wave(count: number): { total: number; bar: (i: number) => [number, number] } {
  const step = count > 1 ? Math.min(STEP, WAVE / (count - 1)) : 0;
  const total = step * Math.max(0, count - 1) + EACH;
  return { total, bar: (i) => [(i * step) / total, (i * step + EACH) / total] };
}

/** One bar's growth, 0 to 1, out of its row's `useFirstShow`, easing out as it reaches its length. */
export function barGrowth(value: Animated.Value, [from, to]: [number, number] = [0, 1]): Animated.AnimatedInterpolation<number> {
  return value.interpolate({ inputRange: [from, to], outputRange: [0, 1], extrapolate: 'clamp', easing: Easing.out(Easing.cubic) });
}

/** A part of a whole, 0 to 100, that grows from nothing over GROW ms when it first shows, and moves when it changes. */
export function usePercent(percent: number): Animated.Value {
  const reduce = useReduceMotion();
  const [value] = useState(() => new Animated.Value(reduce ? percent : 0));
  const shown = useRef(false);
  useEffect(() => {
    if (reduce) {
      value.setValue(percent);
      shown.current = true;
      return;
    }
    const run = Animated.timing(value, {
      toValue: percent,
      duration: shown.current ? CHANGE : GROW,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    shown.current = true;
    run.start();
    return () => run.stop();
  }, [percent, reduce, value]);
  return value;
}

/**
 * Comes into place as it appears: a menu drops in from just above it over
 * DROP ms, a message rises from just below over RISE ms, fading in as it
 * comes. Where nothing moves it's simply there.
 */
export function Arrive({
  from,
  style,
  testID,
  children,
}: {
  from: 'above' | 'below';
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: ReactNode;
}) {
  const reduce = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(reduce ? 1 : 0));
  useEffect(() => {
    if (reduce) {
      progress.setValue(1);
      return;
    }
    const run = Animated.timing(progress, {
      toValue: 1,
      duration: from === 'above' ? DROP : RISE,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    run.start();
    return () => run.stop();
  }, [from, reduce, progress]);
  const distance = from === 'above' ? -6 : 16;
  return (
    <Animated.View
      testID={testID}
      style={[style, { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }] }]}
    >
      {children}
    </Animated.View>
  );
}

/** A tick's box pops into place as it's ticked (not when it shows already ticked): its scale. */
export function usePop(ticked: boolean): Animated.Value {
  const reduce = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const was = useRef(ticked);
  useEffect(() => {
    if (ticked && !was.current && !reduce) {
      scale.setValue(0.6);
      Animated.timing(scale, { toValue: 1, duration: POP, easing: Easing.out(Easing.back(2.2)), useNativeDriver: false }).start();
    }
    was.current = ticked;
  }, [ticked, reduce, scale]);
  return scale;
}
