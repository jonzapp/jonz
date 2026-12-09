import { XIcon } from 'lucide-react-native';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type HostInstance,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TrailingEnd } from '@/components/bar-ends';
import { HazardTape, SIGN_TAPE } from '@/components/hazard-tape';
import { nearEnd } from '@/components/near-end';
import { Body, Lead } from '@/components/text';
import { IconButton } from '@/components/icon-button';
import { GUTTER, INSET, MARK_RADIUS, scrim, SECTION_GAP, SHEET_RADIUS, SLIDE, SPACE, TAP, useTheme, WIDE } from '@/theme';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { useWords } from '@/hooks/use-words';

/**
 * How wide a rail down the window's left is, where one stands (the house's,
 * from WIDE): a sheet centres itself on the page beside it, the one it
 * belongs to, rather than on the whole window.
 */
export const SheetRailContext = createContext(0);

/** How an anchor in a sheet's content says where it is: its view, to be measured against the content. */
const AnchorContext = createContext<((name: string, view: HostInstance) => void) | null>(null);

/**
 * A part of a sheet's content it can open scrolled to (the Sheet's
 * `openAt`), wherever in the content it sits: the John sheet's "If you
 * can't", say, when it opens for that.
 */
export function SheetAnchor({ name, children }: { name: string; children: ReactNode }) {
  const place = useContext(AnchorContext);
  const view = useRef<HostInstance>(null);
  return (
    <View
      ref={view}
      collapsable={false}
      onLayout={() => {
        if (view.current) place?.(name, view.current);
      }}
      testID={`sheet-anchor-${name}`}
    >
      {children}
    </View>
  );
}

/**
 * Something that rises from the bottom over the screen: a form, a menu, the
 * John sheet. A grabber, a 48pt close button, then the content on the
 * pavement. `title` (a Lead, announced as its heading) and `description`
 * head it; leave them out for a sheet that draws its own header. The
 * content sits on the leading edge, like a form on a page, SPACE.md apart;
 * `flush` sets it at the gutter instead, for groups and sections that inset
 * themselves, with SECTION_GAP between them as on a page.
 * The scrim dims the whole window behind it; from WIDE the sheet is a
 * dialog in the middle of the page beside the rail, with no grabber. In the
 * dark, where the scrim and the sheet are nearly one colour, a hairline
 * marks its edge, drawn over it so it takes no room from the content.
 * The dialog is named by `label` (the title, unless it says otherwise: the
 * John sheet draws its own header, so it names itself after the John). The
 * scrim is for a pointer only, out of the focus order and the accessibility
 * tree: the close button and Escape do its job for a keyboard or a screen
 * reader, so the close button is where focus lands as it opens.
 * `tape` lays the front door's hazard tape across its top, for the one
 * sheet that is a brand moment (the invite).
 * `openAt` names a `SheetAnchor` in the content to open scrolled to, when
 * there's more than fits; the sheet scrolls there once each time it opens.
 * `onNearEnd` runs as a scroll nears the end, for a long list that shows
 * its next part then (the time zone picker's).
 * Tapping outside it or the close button puts it away. A sheet changes its
 * own content and never opens a second one.
 * It moves as a phone's own sheets do (docs/style/states.md, "Motion"): the
 * scrim stays where it is, over the whole window, and fades in while the
 * sheet rises from the bottom over SLIDE ms; closing, the sheet slides back
 * down as the scrim fades out, still showing what it showed while open. From
 * WIDE the dialog fades in and out with the scrim. With reduced motion it's
 * simply there, or gone. `onDismissed` runs once it has gone, after its slide
 * out (a modal can't rise while another is still going).
 */
export function Sheet({
  visible,
  title,
  label,
  description,
  onClose,
  onDismissed,
  flush = false,
  tape = false,
  openAt,
  onNearEnd,
  testID,
  children,
}: {
  visible: boolean;
  title?: string;
  /** What the dialog is called, when there's no title or it isn't the name. */
  label?: string;
  description?: string;
  onClose: () => void;
  onDismissed?: () => void;
  flush?: boolean;
  /** The brand tape across the top: the invite sheet's. */
  tape?: boolean;
  /** The `SheetAnchor` to open scrolled to. */
  openAt?: string;
  /** A scroll is nearing the end: a long list shows its next part. */
  onNearEnd?: () => void;
  testID?: string;
  children: ReactNode;
}) {
  const words = useWords();
  const { colors, scheme, type } = useTheme();
  const insets = useSafeAreaInsets();
  const wide = useWindowDimensions().width >= WIDE;
  const rail = useContext(SheetRailContext);
  const { scroll, content, place, measured, reset } = useOpenAt(openAt);
  const { shown, progress } = useComeAndGo(visible);
  // While it goes, it shows what it showed while open: what's in it often goes the moment it closes.
  const face = useLastOpen(visible, { title, label, description, flush, tape, children });
  // iOS says when it has gone (Modal's onDismiss); elsewhere it says so here, once its slide out has ended.
  const wasShown = useRef(shown);
  useEffect(() => {
    if (wasShown.current && !shown && Platform.OS !== 'ios') onDismissed?.();
    wasShown.current = shown;
  }, [shown, onDismissed]);
  useEffect(() => {
    if (!visible) reset();
  }, [visible, reset]);
  // On the web a closed react-native-web Modal holds on to focus until it's
  // gone: typing into the next sheet would land on this one instead. So once
  // it has gone, nothing is left of it.
  if (Platform.OS === 'web' && !shown) return null;
  const shade = scrim(colors, scheme);
  // The scrim fades where it is; the sheet rises from its own height below the window's edge, the dialog fades.
  const moving = !progress
    ? null
    : wide
      ? { opacity: progress }
      : { transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: ['100%', '0%'] }) }] };
  return (
    <Modal
      visible={shown}
      transparent
      animationType="none"
      onRequestClose={onClose}
      onDismiss={onDismissed}
      aria-label={face.label ?? face.title}
    >
      {/* Going, it takes no more taps. */}
      <View style={[styles.fill, !visible && styles.going]}>
        {/* Behind the sheet, the whole window: beside it too, where the sheet is a column. A tap here closes it. */}
        <Animated.View
          aria-hidden
          onStartShouldSetResponder={() => true}
          onResponderRelease={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: shade, opacity: progress ?? 1 }]}
          testID="sheet-scrim"
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.rise, wide && [styles.middle, { paddingLeft: rail }]]}
        >
          <Animated.View
            accessibilityViewIsModal
            testID={testID}
            style={[
              styles.sheet,
              wide && styles.dialog,
              face.tape && styles.taped,
              { backgroundColor: colors.background, paddingBottom: (wide ? 0 : insets.bottom) + SPACE.xl },
              moving,
            ]}
          >
            {face.tape ? (
              <View style={styles.tape}>
                <HazardTape />
              </View>
            ) : null}
            {wide ? null : <View aria-hidden style={[styles.grabber, { backgroundColor: colors.mutedForeground }]} />}
            <View style={styles.top}>
              {/* The title starts where a one-line one would sit beside the close button, however many lines it takes. */}
              {face.title ? (
                <Lead header style={[styles.title, { paddingTop: (TAP - (type.lead.lineHeight ?? 0)) / 2 }]}>
                  {face.title}
                </Lead>
              ) : (
                <View style={styles.title} />
              )}
              <TrailingEnd close>
                <IconButton icon={XIcon} label={words('common.shell.close')} onPress={onClose} testID="sheet-close" />
              </TrailingEnd>
            </View>
            <ScrollView
              ref={scroll}
              keyboardShouldPersistTaps="handled"
              scrollEventThrottle={onNearEnd ? 200 : undefined}
              onScroll={nearEnd(onNearEnd)}
              onLayout={(e) => measured({ height: e.nativeEvent.layout.height })}
              onContentSizeChange={(_width, height) => measured({ content: height })}
              testID="sheet-scroll"
            >
              <View ref={content} collapsable={false} style={[styles.content, face.flush ? styles.flush : styles.inset]}>
                <AnchorContext.Provider value={place}>
                  {face.description ? (
                    <View style={face.flush ? styles.flushText : null}>
                      <Body muted>{face.description}</Body>
                    </View>
                  ) : null}
                  {face.children}
                </AnchorContext.Provider>
              </View>
            </ScrollView>
            {scheme === 'dark' ? (
              <View
                aria-hidden
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, styles.edge, wide && styles.dialogEdge, { borderColor: colors.border }]}
                testID="sheet-edge"
              />
            ) : null}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

/**
 * Coming and going: `shown` while it's drawn, from the moment it opens
 * until its slide out has ended, and `progress`, 0 gone to 1 in place, over
 * SLIDE ms, easing out as it comes and in as it goes (as `SlidePanel` does).
 * With reduced motion there's no progress: it's in place the moment it
 * opens and gone the moment it closes.
 */
function useComeAndGo(visible: boolean): { shown: boolean; progress: Animated.Value | null } {
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(visible);
  if (visible && !shown) setShown(true);
  if (!visible && shown && reduce) setShown(false);
  // From nothing, so a sheet that's open when it's first drawn rises too.
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) {
      progress.setValue(visible ? 1 : 0);
      return;
    }
    const run = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: SLIDE,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: false,
    });
    run.start(({ finished }) => {
      if (finished && !visible) setShown(false);
    });
    return () => run.stop();
  }, [visible, reduce, progress]);
  return { shown, progress: reduce ? null : progress };
}

/** What a sheet shows: as given while it's open, and as it last was while it goes. */
type Face = { title?: string; label?: string; description?: string; flush: boolean; tape: boolean; children: ReactNode };

function useLastOpen(open: boolean, now: Face): Face {
  const [kept, keep] = useState(now);
  const same = (Object.keys(now) as (keyof Face)[]).every((key) => kept[key] === now[key]);
  if (open && !same) keep(now);
  return open ? now : kept;
}

/**
 * Opening scrolled to an anchor. Where the anchor sits is measured against
 * the content once it's laid out, and the scroll waits until the sheet also
 * knows how tall it and its content are, so it never goes past the end. It
 * happens once per opening: after that the scroll is the reader's.
 */
function useOpenAt(openAt: string | undefined) {
  const scroll = useRef<ScrollViewInstance>(null);
  const content = useRef<HostInstance>(null);
  const sizes = useRef<{ height?: number; content?: number; anchor?: number; done?: boolean }>({});
  // Stable, for the effect that calls it as the sheet closes.
  const reset = useCallback(() => {
    sizes.current = {};
  }, []);

  function settle() {
    const { height, content: full, anchor, done } = sizes.current;
    if (done || height === undefined || full === undefined || anchor === undefined) return;
    sizes.current.done = true;
    const y = Math.min(Math.max(anchor - SPACE.lg, 0), Math.max(full - height, 0));
    if (y > 0) scroll.current?.scrollTo({ y, animated: false });
  }

  return {
    scroll,
    content,
    place(name: string, view: HostInstance) {
      if (name !== openAt || !content.current || sizes.current.done) return;
      view.measureLayout(content.current, (_x, y) => {
        sizes.current.anchor = y;
        settle();
      });
    },
    measured(size: { height?: number; content?: number }) {
      Object.assign(sizes.current, size);
      settle();
    },
    reset,
  };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  going: { pointerEvents: 'none' },
  // The sheet at the bottom; taps beside and above it reach the scrim.
  rise: { flex: 1, justifyContent: 'flex-end', pointerEvents: 'box-none' },
  // From WIDE, in the middle of the page beside the rail.
  middle: { justifyContent: 'center', paddingVertical: SPACE.xl },
  sheet: {
    width: '100%',
    maxWidth: 512,
    maxHeight: '90%',
    alignSelf: 'center',
    paddingTop: SPACE.sm,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
  },
  dialog: { borderRadius: SHEET_RADIUS },
  taped: { paddingTop: SIGN_TAPE + SPACE.sm },
  // Clipped to the sheet's rounded top corners.
  tape: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    overflow: 'hidden',
  },
  edge: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
  },
  dialogEdge: { borderWidth: StyleSheet.hairlineWidth, borderRadius: SHEET_RADIUS },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: MARK_RADIUS },
  // The title where the sheet's words start; Close at the top beside a title of any length, its X on the cards'
  // edge, as every bar's last icon is (bar-ends.tsx).
  top: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACE.md,
    paddingHorizontal: GUTTER + INSET,
  },
  title: { flex: 1 },
  content: { paddingTop: SPACE.xs },
  inset: { paddingHorizontal: GUTTER + INSET, gap: SPACE.md },
  flush: { paddingHorizontal: GUTTER, gap: SECTION_GAP },
  flushText: { paddingHorizontal: INSET },
});
