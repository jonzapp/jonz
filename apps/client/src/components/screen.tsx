import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type HostInstance,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';

import { nearEnd } from '@/components/near-end';
import { onRoomChange } from '@/components/slide-panel';
import { useRailWidth } from '@/hooks/use-rail';
import { TourScrollContext } from '@/components/tour/tour-spot';
import { ASIDE, COLUMNS_MIN, CONTENT_MAX, FILL_MAX, GUTTER, SECTION_GAP, useTheme, WIDE } from '@/theme';

const ContentWidth = createContext(CONTENT_MAX);
const TwoColumns = createContext(false);
const Filled = createContext<number | null>(null);
/** The page's own width, for `Columns` to share out before its main column has measured itself. */
const PageWidth = createContext<number | null>(null);
/** How tall the page's scrolling part is on screen, under its title bar, once it has measured itself. */
const PageHeight = createContext<number | null>(null);

/** What scrolling the page does, handed to the main column when two columns each scroll on their own. */
interface PageScroll {
  onNearEnd?: () => void;
  refreshing?: boolean;
  onRefresh?: () => void;
}
const PageScrollContext = createContext<PageScroll>({});

/** The docked side panel's width: ASIDE inside a GUTTER each side. */
const SIDE = ASIDE + 2 * GUTTER;

/** A page's width before it has measured itself: from WIDE, the window less the rail (`rail` wide, open or folded); on a phone, the window. */
export function roomFor(windowWidth: number, rail: number): number {
  return windowWidth >= WIDE ? windowWidth - rail : windowWidth;
}

/** How wide the screen's content may get: a phone's title bar lines up with it, and the Table fits its rows' words to it. */
export function useContentWidth(): number {
  return useContext(ContentWidth);
}

/** Whether this page is in two columns: one that spreads, on a laptop, on a page at least COLUMNS_MIN wide. */
export function useColumns(): boolean {
  return useContext(TwoColumns);
}

/**
 * The content's width when the page fills the room on a laptop (a Screen
 * that `fills`, from WIDE, or the main column of `Columns`), for `Pair` and
 * `Flow` to share out in columns; null anywhere else, where a page is one
 * column.
 */
export function useFilled(): number | null {
  return useContext(Filled);
}

/**
 * How tall a page that fills the room scrolls in on screen (the window under
 * its title bar), for a column that stays in view as the page scrolls
 * (`Pair`'s `stays`) to fit itself to; null until the page has measured
 * itself, and on a page that doesn't fill the room.
 */
export function usePageHeight(): number | null {
  return useContext(PageHeight);
}

/**
 * A house screen's page: its title bar (`bar`, a TitleBar) fixed at the top,
 * then the content, which scrolls and pulls to refresh. The content keeps
 * to CONTENT_MAX, sits GUTTER in from the edges, and puts SECTION_GAP
 * between its children. On a phone it's centred; from WIDE it starts at the
 * page's leading edge, beside the rail and under the title bar's Title, as a
 * desktop app's pages do. A page that `spreads` (Today, Week, House) fills
 * the page instead on a laptop once the page itself is COLUMNS_MIN wide,
 * and its content lays itself out in Columns. The page measures itself, so
 * when something docks beside it (the chat with Jonz) its main column gives
 * up the room, down to a small phone's width, and only past that does it go
 * to one column; on a laptop that one column still fills the room, as a
 * page that `fills` does, so it never stops short of the chat with the room
 * blank beside it. In two columns each scrolls on its
 * own (Columns), so the page itself holds still under the title bar. The
 * title bar keeps clear of the notch; the tabs keep clear of the home bar.
 *
 * A page that `fills` (House's pages on a laptop) runs its content
 * across the room from WIDE, up to FILL_MAX, and lays its sections out side
 * by side with `Pair` and `Flow`; on a phone it's one column, as any page.
 */
export function Screen({
  children,
  bar,
  maxWidth = CONTENT_MAX,
  spreads = false,
  fills = false,
  refreshing,
  onRefresh,
  onNearEnd,
  testID,
}: {
  children: ReactNode;
  bar?: ReactNode;
  maxWidth?: number;
  spreads?: boolean;
  /** From WIDE, the content fills the room (up to FILL_MAX) for its sections to sit in columns. */
  fills?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Scrolled to within a screen of the end: a timeline reads its next page. */
  onNearEnd?: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const windowWidth = useWindowDimensions().width;
  const rail = useRailWidth();
  // Until the page has measured itself, the window less the rail.
  const [measured, setMeasured] = useState<number | null>(null);
  // How tall its scrolling part is, for a column beside a list that stays in view.
  const [height, setHeight] = useState<number | null>(null);
  const width = measured ?? roomFor(windowWidth, rail);
  const two = spreads && windowWidth >= WIDE && width >= COLUMNS_MIN;
  // From WIDE a page that fills, or one that spreads with no room for its panel, runs its content across the room.
  const filling = (fills || spreads) && !two && windowWidth >= WIDE;
  const max = two ? undefined : filling ? FILL_MAX : maxWidth;
  const measures = spreads || filling;
  const onLayout = measures ? (e: LayoutChangeEvent) => setMeasured(e.nativeEvent.layout.width) : undefined;
  // When a panel beside the page has taken or given back its room, the page measures itself in that same frame (the
  // web's onLayout comes a frame after the paint), so it never paints a frame laid out for the old room.
  const self = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    if (!measures) return;
    return onRoomChange(() => {
      const box = (self.current as unknown as { getBoundingClientRect?: () => { width: number } } | null)?.getBoundingClientRect?.();
      if (box && box.width > 0) setMeasured(box.width);
    });
  }, [measures]);
  // What a page that fills has to lay out in: the room less its gutters, up to FILL_MAX.
  const filled = filling ? Math.min(width - 2 * GUTTER, FILL_MAX) : null;
  // A tour scrolls a spot on this page into view through it.
  const scroll = useRef<ScrollViewInstance>(null);
  return (
    <ContentWidth.Provider value={filled ?? max ?? CONTENT_MAX}>
      <TwoColumns.Provider value={two}>
        <PageWidth.Provider value={two ? width : null}>
          <Filled.Provider value={filled}>
            <View ref={self} testID={testID} onLayout={onLayout} style={[styles.screen, { backgroundColor: colors.background }]}>
              {bar}
              <ScrollView
                ref={scroll}
                testID="page-scroll"
                style={styles.scroll}
                onLayout={filled === null ? undefined : (e) => setHeight(e.nativeEvent.layout.height)}
                scrollEventThrottle={onNearEnd ? 200 : undefined}
                onScroll={nearEnd(onNearEnd)}
                contentContainerStyle={[styles.page, { maxWidth: max }, windowWidth >= WIDE && styles.leading, two && styles.filled]}
                refreshControl={
                  // In two columns the main column pulls to refresh, as it's the one that scrolls.
                  onRefresh && !two ? (
                    <RefreshControl refreshing={refreshing ?? false} onRefresh={onRefresh} tintColor={colors.foreground} />
                  ) : undefined
                }
              >
                <TourScrollContext.Provider value={scroll}>
                  <PageScrollContext.Provider value={{ onNearEnd, refreshing, onRefresh }}>
                    <PageHeight.Provider value={filled === null ? null : height}>{children}</PageHeight.Provider>
                  </PageScrollContext.Provider>
                </TourScrollContext.Provider>
              </ScrollView>
            </View>
          </Filled.Provider>
        </PageWidth.Provider>
      </TwoColumns.Provider>
    </ContentWidth.Provider>
  );
}

/**
 * A page in two columns: what you act on in `main`, what you glance at in
 * `side`, each keeping SECTION_GAP between its sections. The main column
 * runs to the panel at any width, leaving no room blank between them, and a
 * `Pair` or `Flow` in it shares that width out in columns as it does on a
 * page that fills the room. The side is a panel docked to the
 * window's right edge, the page's whole height under the title bar, with a
 * hairline down its leading side, as House's list of its pages is docked on
 * the left: ASIDE wide inside a GUTTER each side. Only for a page in two
 * columns (useColumns); a page in one keeps its phone order, which these two
 * lists may not follow.
 *
 * Each column scrolls on its own, as a mail app's list and message do: a
 * long list never carries the panel beside it away, and a long panel can be
 * read to its end without losing your place in the list. The main column
 * does what scrolling the page would (reads more near the end, pulls to
 * refresh). The two fill the page under the title bar, laid over the
 * page's own scroll, which then has nothing to scroll.
 *
 * With nothing for the panel (`side` null: Today before the first deal) no
 * panel is drawn, not even its hairline: the main column runs across the
 * page, up to FILL_MAX, as a page that fills does.
 */
export function Columns({ main, side }: { main: ReactNode; side: ReactNode | null }) {
  const { colors } = useTheme();
  const scroll = useContext(PageScrollContext);
  const mainRef = useRef<ScrollViewInstance>(null);
  const sideRef = useRef<ScrollViewInstance>(null);
  // The main column's width, for a Pair or Flow in it: what's left of the page beside the panel until it has
  // measured itself, so a page opens in its columns rather than switching to them.
  const page = useContext(PageWidth);
  const [measured, setMeasured] = useState<number | null>(null);
  const alone = side == null;
  const width = measured ?? (page === null ? null : alone ? Math.min(page - 2 * GUTTER, FILL_MAX) : page - SIDE - GUTTER - SECTION_GAP);
  return (
    <View style={styles.columns} testID="columns">
      <ScrollView
        ref={mainRef}
        testID="column-main-scroll"
        style={styles.mainScroll}
        contentContainerStyle={[styles.mainPage, alone && styles.mainAlone]}
        scrollEventThrottle={scroll.onNearEnd ? 200 : undefined}
        onScroll={nearEnd(scroll.onNearEnd)}
        refreshControl={
          scroll.onRefresh ? (
            <RefreshControl refreshing={scroll.refreshing ?? false} onRefresh={scroll.onRefresh} tintColor={colors.foreground} />
          ) : undefined
        }
      >
        <ContentWidth.Provider value={CONTENT_MAX}>
          <TourScrollContext.Provider value={mainRef}>
            <Filled.Provider value={width}>
              <View style={[styles.main, alone && styles.mainFills]} onLayout={(e) => setMeasured(e.nativeEvent.layout.width)} testID="column-main">
                {main}
              </View>
            </Filled.Provider>
          </TourScrollContext.Provider>
        </ContentWidth.Provider>
      </ScrollView>
      {alone ? null : (
        <ScrollView
          ref={sideRef}
          testID="column-side"
          style={[styles.side, { borderLeftColor: colors.border }]}
          contentContainerStyle={styles.sidePage}
        >
          <ContentWidth.Provider value={ASIDE}>
            <TourScrollContext.Provider value={sideRef}>{side}</TourScrollContext.Provider>
          </ContentWidth.Provider>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flex: 1 },
  page: {
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: GUTTER,
    paddingTop: GUTTER,
    paddingBottom: SECTION_GAP,
    gap: SECTION_GAP,
    flexGrow: 1,
  },
  // From WIDE, on the page's leading edge rather than in the middle.
  leading: { alignSelf: 'flex-start' },
  // Two columns fill the page, the side panel reaching its right edge and its foot.
  filled: { paddingRight: 0, paddingBottom: 0 },
  // Over the whole page, from the title bar's hairline to the foot: the page's padding is the columns' own.
  columns: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, flexDirection: 'row', alignItems: 'stretch' },
  // The main column runs to the panel at any width, its scroll bar by the hairline.
  mainScroll: { flex: 1, minWidth: 0 },
  mainPage: { paddingLeft: GUTTER, paddingRight: SECTION_GAP, paddingTop: GUTTER, paddingBottom: SECTION_GAP },
  main: { width: '100%', gap: SECTION_GAP },
  // No panel: a GUTTER at the page's right edge, as on its left, and the column stops at FILL_MAX.
  mainAlone: { paddingRight: GUTTER },
  mainFills: { maxWidth: FILL_MAX },
  // Docked to the right edge, the page's whole height under the title bar.
  side: { flexGrow: 0, flexShrink: 0, width: SIDE, borderLeftWidth: StyleSheet.hairlineWidth },
  sidePage: { paddingTop: GUTTER, paddingHorizontal: GUTTER, paddingBottom: SECTION_GAP, gap: SECTION_GAP },
});
