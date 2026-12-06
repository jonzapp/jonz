import type { Href } from 'expo-router';
import { ChevronLeftIcon, CircleQuestionMarkIcon, EllipsisIcon, SparklesIcon } from 'lucide-react-native';
import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type HostInstance, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { measurePlace, type MenuPlace } from '@/components/drop-menu';
import { MeasureWidth } from '@/components/measure-width';
import { useContentWidth } from '@/components/screen';
import { Lead, Meta, Title } from '@/components/text';
import { IconButton } from '@/components/icon-button';
import { useTour } from '@/components/tour/tour-context';
import { TourSpot } from '@/components/tour/tour-spot';
import { AskPanelContext, useAskJonz, useAskPanelOpen } from '@/hooks/use-ask-jonz';
import { useBack, useNamePage } from '@/hooks/use-back';
import { GUTTER, HAIR, INSET, SECTION_GAP, SPACE, TITLE_BAR, useTheme, WIDE } from '@/theme';
import { useWords } from '@/hooks/use-words';

/**
 * A button a part of the app puts at the edge of every title bar inside it,
 * where a house's sparkles go: the owner's pages put the sparkles that open
 * the owner's Ask Jonz there. Nothing elsewhere.
 */
export const BarEdgeContext = createContext<ReactNode>(null);

/**
 * The top of every house screen, in place of the old wordmark strip: the
 * screen's one Title (caps, one line) on the pavement with a hairline under
 * it, and on the right one group of buttons in a fixed order: the screen's
 * own button (`right`, a MoreButton or Today's "You ▾"), Help's question
 * mark, then the sparkles that open Jonz (Describe your house, or Ask Jonz
 * once there's a list) at the edge. Every page in a house carries Help and
 * the sparkles (the sparkles for whoever may use the chat), icons alone, so
 * every bar is alike. The buttons' squares touch, so the
 * gaps between them are even, and switching tabs moves nothing. Every bar,
 * a tab's or a pushed page's, is the same one line, 52 tall, so opening a
 * page never moves what's under the bar. What a page says about itself
 * (Today's date, House's housemates, the Wall's "What's happened") is its
 * page's TopLine, not a second line here. A pushed page's back goes to the
 * page you came from, whichever tab that was (`useBack`); the page passes
 * `back`, the page above it, where back goes when nothing opened it (a
 * link, a refresh), or `onBack` for a back that stays on the page (Your
 * chats back to the chat): either way it's a chevron alone at the leading
 * edge, hanging out to the cards' edge, spoken as "Back to House" (where it
 * goes; `backLabel` names the page above). Anything else
 * on the leading edge (`lead`, Ask Jonz's Your chats, where chat apps put
 * the way to your chats) moves along after it, before the Title. It keeps
 * clear of the notch. On a phone it lines up with the content below it;
 * from WIDE it holds the edges of the page beside the rail, as a desktop
 * app's toolbar does: the Title where the page's words start, the sparkles
 * at the window's right edge.
 * Every bar inside the tour player carries Help's question mark just inside
 * the sparkles, or at the edge without them: it opens the Help sheet, with a
 * tour of the page. `unseen` keeps the Title for a screen reader only: the
 * chat's bar, which needs no name over it, as chat apps' bars don't.
 * `end` is a panel's Close, the last thing at the edge, after Help: what puts
 * the panel away is always the outermost button. `docked` is a panel's bar
 * beside the page, with its Close where the sparkles go.
 */
export function TitleBar({
  title,
  right,
  back,
  backLabel,
  ask,
  unseen = false,
  lead,
  onBack,
  end,
  docked = false,
  holdBack,
}: {
  title: string;
  /** The screen's own button, just inside the sparkles. */
  right?: ReactNode;
  /** The page above this one: where back goes when nothing opened this page, or when that page did. */
  back?: Href;
  /** The page above, in words ("House"); "Back" when left out. */
  backLabel?: string;
  /** Show the sparkles that open the chat with Jonz: on every house page for whoever may use it, unless this says not. */
  ask?: boolean;
  /** The Title for a screen reader only, nothing to see (the chat's bar). */
  unseen?: boolean;
  /** One button on the leading edge, before the Title. */
  lead?: ReactNode;
  /** A back (named by `backLabel`) that stays on this page, in place of `back`. */
  onBack?: () => void;
  /** A panel's Close: at the very edge, after Help. */
  end?: ReactNode;
  /** A panel beside the page: its Close where the sparkles go. */
  docked?: boolean;
  /** Back goes only when held this long (ms), not on a tap: the kitchen board. */
  holdBack?: number;
}) {
  const words = useWords();
  backLabel ??= words('common.shell.back');
  // A page's name, for the back of a page it opens ("Back to Track record").
  useNamePage(title);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentWidth();
  const windowWidth = useWindowDimensions().width;
  const wide = windowWidth >= WIDE;
  const maxWidth = wide ? undefined : contentWidth;
  const canAsk = useContext(AskPanelContext)?.canAsk ?? false;
  // A panel's bar has its own Close where the sparkles go.
  const sparkles = ask ?? (canAsk && !docked);
  const tours = useTour();
  const help = tours != null;
  const edge = useContext(BarEdgeContext);
  const backButton = back != null || onBack != null ? <BackButton to={back} onPress={onBack} label={backLabel} hold={holdBack} /> : null;
  return (
    <View
      testID="title-bar"
      style={[styles.bar, { paddingTop: insets.top, backgroundColor: colors.background, borderBottomColor: colors.border }]}
    >
      <View style={[styles.inner, { maxWidth }]}>
        <View style={styles.line}>
          {backButton != null || lead != null ? (
            // Back first, at the edge, then the page's own leading button; their squares touch.
            <View testID="bar-lead" style={[styles.tools, styles.lead, backButton != null && styles.leadBack, backButton != null && lead == null && styles.backAlone]}>
              {backButton}
              {lead}
            </View>
          ) : null}
          <View style={styles.words}>
            {unseen ? <Title style={styles.unseen}>{title}</Title> : <BarTitle title={title} />}
          </View>
          {right != null || help || sparkles || edge != null || end != null ? (
            // One group at the edge, in a fixed order with no gaps of its own: the
            // screen's button, Help, then the sparkles (or a panel's Close) at the edge.
            <View testID="bar-tools" style={[styles.tools, styles.trail]}>
              {right}
              {help ? (
                <TourSpot id="shell.help">
                  <IconButton icon={CircleQuestionMarkIcon} label={words('door.tour.open')} onPress={tours.openHelp} testID="help-button" />
                </TourSpot>
              ) : null}
              {sparkles ? <AskButton /> : edge}
              {end}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/**
 * The page's Title, never cut off with "…" or broken mid-word, and never
 * making the bar taller than its 52: on one line at its own size where it
 * fits; where it doesn't (This week at 320 beside three buttons, a pushed
 * page's title beside its back), a step smaller on one line, the Lead's 22;
 * where that won't fit either, as small as it must be on one line, down to
 * the RowTitle's 17 (PREFERENCES beside back, Help and the sparkles at
 * 320); and past that, over two lines of TWO_LINES' size, which sit inside
 * the bar's height (MONEY BY MONTH at 320), smaller still for a word too
 * long for a line. Its own width, and its longest word's, are measured
 * once, unseen, for each title; after that, which way it goes follows the
 * room alone.
 */
function BarTitle({ title }: { title: string }) {
  const { type } = useTheme();
  const [room, setRoom] = useState(0);
  const word = longestWord(title);
  const [measured, setMeasured] = useState<{ title: string; whole?: number; word?: number }>({ title });
  const known = measured.title === title ? measured : { title };
  const width = known.whole ?? null;
  const wordWidth = word === title ? width : (known.word ?? null);
  const measure = (part: 'whole' | 'word') => (w: number) => setMeasured((was) => ({ ...(was.title === title ? was : { title }), [part]: w }));
  const fit = barTitleFit({ room, width, wordWidth }, type);
  const lineHeight =
    fit.size === null ? undefined : fit.lines === 2 ? Math.round((fit.size * TWO_LINES.apart) / TWO_LINES.size) : Math.round((fit.size * Number(type.lead.lineHeight)) / Number(type.lead.fontSize));
  return (
    <View style={styles.titleRoom} onLayout={(event) => setRoom(event.nativeEvent.layout?.width ?? 0)} testID="title-room">
      <Title
        numberOfLines={fit.lines}
        // Smaller than 28 for a title too long for its line, still Black caps.
        style={[styles.title, fit.size !== null && { fontSize: fit.size, lineHeight }, fit.lines === 2 && styles.twoLines]}
      >
        {title}
      </Title>
      {room > 0 && width === null ? (
        <MeasureWidth style={[type.title, styles.title]} onWidth={measure('whole')} testID="title-measure">
          {title}
        </MeasureWidth>
      ) : null}
      {room > 0 && wordWidth === null && word !== title ? (
        <MeasureWidth style={[type.title, styles.title]} onWidth={measure('word')} testID="title-measure-word">
          {word}
        </MeasureWidth>
      ) : null}
    </View>
  );
}

function titleSize(type: { title: TextStyle }): number {
  return Number(type.title.fontSize);
}

/** The title's longest word, which a line can't break. */
function longestWord(title: string): string {
  return title.split(/\s+/).reduce((a, b) => (b.length > a.length ? b : a), '');
}

/**
 * The size and lines a bar's Title takes: its own 28 on one line where it
 * fits the room; else the Lead's 22 on one line; else as small as fits one
 * line, down to ONE_LINE_MIN; else two lines of TWO_LINES' size (or less,
 * so the whole fits two lines and its longest word one), which stay inside
 * the bar's 52. Widths are measured at 28 and scale with the size.
 */
function barTitleFit(
  { room, width, wordWidth }: { room: number; width: number | null; wordWidth: number | null },
  type: { title: TextStyle; lead: TextStyle },
): { size: number | null; lines: 1 | 2 } {
  if (width === null || room <= 0 || width <= room) return { size: null, lines: 1 };
  const full = titleSize(type);
  const lead = Number(type.lead.fontSize);
  // The size at which `w` (measured at 28) fills `lines` lines of the room.
  const filling = (w: number, lines: number) => Math.floor(((room - SMALL_SPARE) * lines * full) / w);
  if ((width * lead) / full + SMALL_SPARE <= room) return { size: lead, lines: 1 };
  const one = filling(width, 1);
  if (one >= ONE_LINE_MIN) return { size: one, lines: 1 };
  // Lines break between words, so two lines hold a little less than twice one.
  const two = filling(width, TWO_LINE_ROOM);
  const longest = wordWidth === null ? TWO_LINES.size : filling(wordWidth, 1);
  return { size: Math.min(TWO_LINES.size, two, longest), lines: 2 };
}

/**
 * What a tab says about itself, first on its page under the bar: Today's
 * date, House's "4 housemates, £20 a month each". Meta on the card's
 * leading edge, 24 tall like Week's range line, with the page's first card
 * 8 under it rather than a section gap.
 */
export function TopLine({ children }: { children: string }) {
  return (
    <View testID="top-line" style={styles.topLine}>
      <Meta numberOfLines={1}>{children}</Meta>
    </View>
  );
}

/**
 * The page's own name, first on the page under a bar that names the tab:
 * House's bar says HOUSE, like its tab, and the house's name ("29D Upper
 * Clapton Road") is this, the Lead's 22 Bold as typed, over as many lines as
 * it needs, never cut off. Announced as the page's heading.
 */
export function PageName({ children }: { children: string }) {
  return (
    <View testID="page-name" style={styles.pageName}>
      <Lead header>{children}</Lead>
    </View>
  );
}

/**
 * Back to the place it names: a chevron alone at the bar's leading edge,
 * spoken as "Back to House". It pops the stack down to `to` when that's
 * under this page, and puts `to` in this page's place when it isn't, so a
 * page reached from another tab (Today's setup card, say) still goes to
 * House, not back to the tab it came from. `onPress` is a back that stays
 * on the page. With `hold`, only a press held that long goes back.
 */
/**
 * The bar's back: to the page you came from (`useBack`), or the page above
 * this one (`to`) when nothing opened it; `onPress` for a back that stays
 * on the page. Named for where it goes: "Back to House".
 */
function BackButton({ to, onPress, label, hold }: { to?: Href; onPress?: () => void; label: string; hold?: number }) {
  return onPress ? <BackIcon place={label} go={onPress} hold={hold} /> : <BackToPage to={to} label={label} hold={hold} />;
}

function BackToPage({ to, label, hold }: { to?: Href; label: string; hold?: number }) {
  const { place, go } = useBack(to, label);
  return <BackIcon place={place} go={go} hold={hold} />;
}

function BackIcon({ place, go, hold }: { place: string; go: () => void; hold?: number }) {
  const words = useWords();
  return (
    <IconButton
      icon={ChevronLeftIcon}
      label={place === words('common.shell.back') ? place : words('common.shell.backTo', { place })}
      onPress={go}
      hold={hold}
      testID="back"
    />
  );
}

/**
 * The title bar's sparkles: open the chat with Jonz, to start or change the
 * list. Their icon alone, named for a screen reader. From WIDE they open and close the panel beside the page, like a
 * sidebar's button: they look the same either way, since the open panel is
 * the sign (a screen reader hears it as expanded). On a phone they open the
 * chat's page.
 */
function AskButton() {
  const words = useWords();
  const ask = useAskJonz('toggle');
  const open = useAskPanelOpen();
  return (
    <TourSpot id="shell.ask">
      <IconButton
        icon={SparklesIcon}
        label={words('ask.draft.open')}
        expanded={'onPress' in ask ? open : undefined}
        onPress={'onPress' in ask ? ask.onPress : undefined}
        href={'href' in ask ? ask.href : undefined}
        testID="ask-jonz"
      />
    </TourSpot>
  );
}

/**
 * The title bar's "•••": opens the screen's ActionMenu, saying where it is
 * from WIDE so the menu drops from it (null on a phone, for a sheet).
 */
export function MoreButton({ onPress, testID = 'more' }: { onPress: (place: MenuPlace | null) => void; testID?: string }) {
  const words = useWords();
  const width = useWindowDimensions().width;
  const self = useRef<HostInstance>(null);
  const open = () => (width >= WIDE ? measurePlace(self, width, onPress) : onPress(null));
  return (
    <View ref={self} collapsable={false}>
      <IconButton icon={EllipsisIcon} label={words('common.shell.more')} onPress={open} testID={testID} />
    </View>
  );
}

/** What a step-smaller Title keeps to spare on its one line. */
const SMALL_SPARE = 4;
/** The smallest a Title goes on one line before it takes two: the RowTitle's 17. */
const ONE_LINE_MIN = 17;
/** A Title over two lines: two of these, with the Title's 4 above, fit the bar's 52 inside its own 4 above and below. */
const TWO_LINES = { size: 16, apart: 19 };
/** How much of two lines' room a title over two can count on, as lines break between words. */
const TWO_LINE_ROOM = 1.7;

const styles = StyleSheet.create({
  bar: { borderBottomWidth: StyleSheet.hairlineWidth },
  inner: { width: '100%', alignSelf: 'center', paddingHorizontal: GUTTER + INSET },
  line: {
    minHeight: TITLE_BAR,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    paddingVertical: SPACE.xs,
  },
  words: { flex: 1, minWidth: 0 },
  // Overpass's caps sit high in their line, so the title comes down a little.
  title: { paddingTop: SPACE.xs },
  // Two small lines sit closer under the bar's top, so both fit its 52.
  twoLines: { paddingTop: HAIR },
  // The Title's room, clipping its measure.
  titleRoom: { overflow: 'hidden' },
  // Heard, not seen: a point of nothing, as a web page's visually hidden heading.
  unseen: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  // The buttons' 48 squares touch, so every glyph is the same 48 from the next;
  // the last one's glyph lines up with the content's edge, and they sit in the
  // bar's own 4 above and below.
  tools: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', marginVertical: -SPACE.xs },
  trail: { marginRight: -SPACE.md },
  // The first leading button's glyph on the content's edge, and the Title 4 after the last square (the line's gap less 8).
  lead: { marginLeft: -SPACE.md, marginRight: -SPACE.sm },
  // Back's chevron hangs out to the cards' edge (GUTTER), left of where the words start, as a phone's back does:
  // its square's own room, the line's inset, and the 8 the chevron's stroke sits inside its glyph.
  leadBack: { marginLeft: -SPACE.md - INSET - SPACE.sm },
  // A chevron alone ends well inside its square, so the Title comes in to its square's edge.
  backAlone: { marginRight: -SPACE.md },
  pageName: { paddingHorizontal: INSET, marginBottom: SPACE.sm - SECTION_GAP },
  topLine: { minHeight: 24, justifyContent: 'center', paddingHorizontal: INSET, marginBottom: SPACE.sm - SECTION_GAP },
});
