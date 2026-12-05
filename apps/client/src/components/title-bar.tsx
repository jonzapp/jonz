import { useRouter, type Href } from 'expo-router';
import { ChevronLeftIcon, CircleQuestionMarkIcon, EllipsisIcon, SparklesIcon } from 'lucide-react-native';
import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type HostInstance, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { measurePlace, type MenuPlace } from '@/components/drop-menu';
import { MeasureWidth } from '@/components/measure-width';
import { useContentWidth } from '@/components/screen';
import { Lead, Meta, Title } from '@/components/text';
import { IconButton } from '@/components/icon-button';
import { useTour } from '@/components/tour/tour-context';
import { TourSpot } from '@/components/tour/tour-spot';
import { AskPanelContext, useAskJonz, useAskPanelOpen } from '@/hooks/use-ask-jonz';
import { FONT, GUTTER, HAIR, INSET, SECTION_GAP, SPACE, TAP, TITLE_BAR, useTheme, WIDE } from '@/theme';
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
 * gaps between them are even, and switching tabs moves nothing: every tab's bar
 * is the same 52 tall. What a tab says about itself (Today's date, House's
 * housemates) is its page's TopLine, not a second line here. A pushed page
 * passes `back`, the page its back goes to, whatever came before it: a
 * link-like "‹ House" (`backLabel`, the place it goes back to) sits on its
 * own line above the Title, which stays on the leading edge, and may carry
 * `sub` as a Meta line under the Title (74 tall, with its own room above
 * the Title and under the sub). It keeps clear of the notch. On a phone it
 * lines up with the content below it; from WIDE it holds the edges of the
 * page beside the rail, as a desktop app's toolbar does: the Title where the
 * page's words start, the sparkles at the window's right edge.
 * Every bar inside the tour player carries Help's question mark just inside
 * the sparkles, or at the edge without them: it opens the Help sheet, with a
 * tour of the page. `unseen` keeps the Title for a screen reader only: the
 * chat's bar, which needs no name over it, as chat apps' bars don't.
 * `lead` is a button on the leading edge before the Title, its glyph on the
 * content's edge as the last one's is on the trailing edge: Ask Jonz's Your
 * chats, where chat apps put the way to your chats. `onBack` is a back link
 * that doesn't leave the page (Your chats back to the chat), in place of `back`.
 * `end` is a panel's Close, the last thing at the edge, after Help: what puts
 * the panel away is always the outermost button.
 * `docked` is a panel's bar beside the page: it stays the page bar's 52 so
 * the two read as one strip across the window, so its back (`onBack`) is a
 * chevron on the leading edge rather than a line of its own above the Title.
 */
export function TitleBar({
  title,
  sub,
  right,
  back,
  backLabel,
  ask,
  unseen = false,
  lead,
  onBack,
  end,
  docked = false,
}: {
  title: string;
  /** A pushed page's line under the Title ("Sam, admin"). */
  sub?: string;
  /** The screen's own button, just inside the sparkles. */
  right?: ReactNode;
  back?: Href;
  /** Where back goes, in words ("House"); "Back" when left out. */
  backLabel?: string;
  /** Show the sparkles that open the chat with Jonz: on every house page for whoever may use it, unless this says not. */
  ask?: boolean;
  /** The Title for a screen reader only, nothing to see (the chat's bar). */
  unseen?: boolean;
  /** One button on the leading edge, before the Title. */
  lead?: ReactNode;
  /** A back link (named by `backLabel`) that stays on this page, in place of `back`. */
  onBack?: () => void;
  /** A panel's Close: at the very edge, after Help. */
  end?: ReactNode;
  /** A panel beside the page: always 52 tall, its back a chevron before the Title. */
  docked?: boolean;
}) {
  const words = useWords();
  backLabel ??= words('common.shell.back');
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
  // A docked panel's back is a chevron on the leading edge, in the bar's one line.
  const inlineBack = docked && onBack != null;
  const pushed = back != null || (onBack != null && !inlineBack);
  const edge = useContext(BarEdgeContext);
  const leading = inlineBack ? (
    <IconButton
      icon={ChevronLeftIcon}
      label={backLabel === words('common.shell.back') ? backLabel : words('common.shell.backTo', { place: backLabel })}
      onPress={onBack}
      testID="back"
    />
  ) : (
    lead
  );
  return (
    <View
      testID="title-bar"
      style={[styles.bar, { paddingTop: insets.top, backgroundColor: colors.background, borderBottomColor: colors.border }]}
    >
      <View style={[styles.inner, { maxWidth }]}>
        {back != null ? <BackLink to={back} label={backLabel} /> : onBack && !inlineBack ? <BackLink onPress={onBack} label={backLabel} /> : null}
        <View style={[styles.line, sub ? styles.withSub : null, pushed && styles.pushed]}>
          {leading != null ? (
            <View testID="bar-lead" style={[styles.tools, styles.lead]}>
              {leading}
            </View>
          ) : null}
          <View style={styles.words}>
            {unseen ? <Title style={styles.unseen}>{title}</Title> : <BarTitle title={title} />}
            {sub ? <Meta>{sub}</Meta> : null}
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
 * The page's Title, never cut off with "…" or broken mid-word: on one line
 * at its own size where it fits; where it doesn't (This week at 320 beside
 * three buttons, a long house's name), a step smaller on one line, so the
 * bar keeps its 52 and lines up with the panel's beside it; where that
 * won't fit either, a step smaller over two lines; and a word too long for
 * a line even then (PREFERENCES beside Help and the sparkles at 320) as
 * small as it must be to fit whole. Its own width, and its longest word's,
 * are measured once, unseen, for each title; after that, which way it goes
 * follows the room alone.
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
  const fontSize = barTitleSize({ room, width, wordWidth }, type);
  return (
    <View style={styles.titleRoom} onLayout={(event) => setRoom(event.nativeEvent.layout?.width ?? 0)} testID="title-room">
      <Title
        numberOfLines={fontSize === null || (width ?? 0) * (fontSize / titleSize(type)) + SMALL_SPARE <= room ? 1 : 2}
        // A step down from 28 for a title too long for its line, still Black caps: the Lead's size, or less for a long word.
        style={[styles.title, fontSize !== null && { fontSize, lineHeight: Math.round((fontSize * Number(type.lead.lineHeight)) / Number(type.lead.fontSize)) }]}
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
 * The size a bar's Title takes: null for its own 28 where it fits the room;
 * else the Lead's 22; else, for a word too long for a line at 22, as small as
 * fits it whole (widths are measured at 28, and scale with the size).
 */
function barTitleSize(
  { room, width, wordWidth }: { room: number; width: number | null; wordWidth: number | null },
  type: { title: TextStyle; lead: TextStyle },
): number | null {
  if (width === null || room <= 0 || width <= room) return null;
  const lead = Number(type.lead.fontSize);
  const at = (w: number, size: number) => (w * size) / titleSize(type) + SMALL_SPARE;
  if (wordWidth === null || at(wordWidth, lead) <= room) return lead;
  return Math.floor(((room - SMALL_SPARE) * titleSize(type)) / wordWidth);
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
 * Back to the place it names: a chevron and the place's name in Body Bold,
 * the chevron hanging just left of the leading edge. Spoken as "Back to
 * House". It pops the stack down to `to` when that's under this page, and
 * puts `to` in this page's place when it isn't, so a page reached from
 * another tab (Today's setup card, say) still goes to House, not back to
 * the tab it came from.
 */
function BackLink({ to, onPress, label }: { to?: Href; onPress?: () => void; label: string }) {
  const words = useWords();
  const { colors, type } = useTheme();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label === words('common.shell.back') ? label : words('common.shell.backTo', { place: label })}
      onPress={onPress ?? (() => to && router.dismissTo(to))}
      testID="back"
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}
    >
      <ChevronLeftIcon size={20} color={colors.foreground} aria-hidden />
      <Text numberOfLines={1} style={[type.body, styles.backWords]}>
        {label}
      </Text>
    </Pressable>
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
  // With a sub line: the kit's 10 above (the Title's own 4 comes on top) and 8 under it.
  withSub: { paddingTop: SPACE.sm + HAIR, paddingBottom: SPACE.sm },
  // Under a back link: no 52 of its own, and a little room under the Title.
  pushed: { minHeight: 0, paddingTop: 0, paddingBottom: SPACE.sm },
  words: { flex: 1, minWidth: 0 },
  // Overpass's caps sit high in their line, so the title comes down a little.
  title: { paddingTop: SPACE.xs },
  // The Title's room, clipping its measure.
  titleRoom: { overflow: 'hidden' },
  // Heard, not seen: a point of nothing, as a web page's visually hidden heading.
  unseen: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  // The buttons' 48 squares touch, so every glyph is the same 48 from the next;
  // the last one's glyph lines up with the content's edge, and they sit in the
  // bar's own 4 above and below.
  tools: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', marginVertical: -SPACE.xs },
  trail: { marginRight: -SPACE.md },
  // The leading button's glyph on the content's edge, and the Title 4 after its square (the line's gap less 8).
  lead: { marginLeft: -SPACE.md, marginRight: -SPACE.sm },
  back: {
    alignSelf: 'flex-start',
    minHeight: TAP,
    flexDirection: 'row',
    alignItems: 'center',
    gap: HAIR,
    // The chevron's own margin hangs it left of the leading edge.
    marginLeft: -SPACE.sm,
    paddingRight: SPACE.sm,
  },
  backWords: { fontFamily: FONT.bold },
  pressed: { opacity: 0.6 },
  pageName: { paddingHorizontal: INSET, marginBottom: SPACE.sm - SECTION_GAP },
  topLine: { minHeight: 24, justifyContent: 'center', paddingHorizontal: INSET, marginBottom: SPACE.sm - SECTION_GAP },
});
