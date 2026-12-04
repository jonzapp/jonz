import { useRouter, type Href } from 'expo-router';
import { ChevronLeftIcon, CircleQuestionMarkIcon, EllipsisIcon, SparklesIcon } from 'lucide-react-native';
import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type HostInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { measurePlace, type MenuPlace } from '@/components/drop-menu';
import { MeasureWidth } from '@/components/measure-width';
import { useContentWidth } from '@/components/screen';
import { Meta, Title } from '@/components/text';
import { IconButton } from '@/components/icon-button';
import { useTour } from '@/components/tour/tour-context';
import { TourSpot } from '@/components/tour/tour-spot';
import { askPanelWidth, useAskJonz, useAskPanelOpen } from '@/hooks/use-ask-jonz';
import { FONT, GUTTER, HAIR, INSET, RAIL, SECTION_GAP, SPACE, TAP, TITLE_BAR, useTheme, WIDE } from '@/theme';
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
 * mark, then the sparkles that open Jonz (`ask`: Describe your house, or Ask
 * Jonz once there's a list) at the edge. The buttons' squares touch, so the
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
 * A house's tabs (a bar with no `back`, inside the tour player) carry Help's
 * question mark just inside the sparkles, or at the edge without them (a
 * housemate): it opens the Help sheet, with a tour of the page.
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
  ask = false,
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
  /** Show the sparkles that open the chat with Jonz (admins). */
  ask?: boolean;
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
  const panelOpen = useAskPanelOpen();
  // On a laptop, Help and Ask Jonz say their names beside their icons, where a sparkle alone doesn't say Ask Jonz:
  // on the page's bar, when the page beside the rail (and the chat, when it's open) has room for them and its Title.
  // Never on a panel's bar, which stays one line beside the page's.
  const room = windowWidth - RAIL - (panelOpen ? askPanelWidth(windowWidth) : 0);
  const named = wide && !docked && room >= NAMED_ROOM;
  const tours = useTour();
  const help = tours != null && back == null && onBack == null;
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
            <BarTitle title={title} />
            {sub ? <Meta numberOfLines={1}>{sub}</Meta> : null}
          </View>
          {right != null || help || ask || edge != null || end != null ? (
            // One group at the edge, in a fixed order with no gaps of its own: the
            // screen's button, Help, then the sparkles (or a panel's Close) at the edge.
            <View testID="bar-tools" style={[styles.tools, styles.trail]}>
              {right}
              {help ? (
                <TourSpot id="shell.help">
                  <IconButton icon={CircleQuestionMarkIcon} label={words('door.tour.open')} named={named} onPress={tours.openHelp} testID="help-button" />
                </TourSpot>
              ) : null}
              {ask ? <AskButton named={named} /> : edge}
              {end}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/**
 * The page's Title, never cut off with "…": on one line at its own size
 * where it fits; where it doesn't (This week at 320 beside three buttons, a
 * long house's name), a step smaller on one line, so the bar keeps its 52
 * and lines up with the panel's beside it; and only where that won't fit
 * either, a step smaller over two lines. Its own width is measured once,
 * unseen, for each title; after that, which way it goes follows the room
 * alone.
 */
function BarTitle({ title }: { title: string }) {
  const { type } = useTheme();
  const [room, setRoom] = useState(0);
  const [natural, setNatural] = useState<{ title: string; width: number } | null>(null);
  const width = natural !== null && natural.title === title ? natural.width : null;
  const long = width !== null && room > 0 && width > room;
  // A step smaller, the words scale with the size; a little to spare for the letters' own spacing.
  const smallFits = width !== null && (width * Number(type.lead.fontSize)) / Number(type.title.fontSize) + SMALL_SPARE <= room;
  return (
    <View style={styles.titleRoom} onLayout={(event) => setRoom(event.nativeEvent.layout?.width ?? 0)} testID="title-room">
      <Title
        numberOfLines={long && !smallFits ? 2 : 1}
        // A step down from 28 for a title too long for its line: the Lead's size, still Black caps.
        style={[styles.title, long && { fontSize: type.lead.fontSize, lineHeight: type.lead.lineHeight }]}
      >
        {title}
      </Title>
      {room > 0 && width === null ? (
        <MeasureWidth style={[type.title, styles.title]} onWidth={(w) => setNatural({ title, width: w })} testID="title-measure">
          {title}
        </MeasureWidth>
      ) : null}
    </View>
  );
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
 * list. On a laptop they say "Ask Jonz" beside them (`named`). From WIDE they open and close the panel beside the page, like a
 * sidebar's button: they look the same either way, since the open panel is
 * the sign (a screen reader hears it as expanded). On a phone they open the
 * chat's page.
 */
function AskButton({ named }: { named: boolean }) {
  const words = useWords();
  const ask = useAskJonz('toggle');
  const open = useAskPanelOpen();
  return (
    <TourSpot id="shell.ask">
      <IconButton
        icon={SparklesIcon}
        label={words('ask.draft.open')}
        named={named}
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

/** How wide the page beside the rail must be for Help and Ask Jonz to say their names: room for both beside a long Title. */
const NAMED_ROOM = 600;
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
  topLine: { minHeight: 24, justifyContent: 'center', paddingHorizontal: INSET, marginBottom: SPACE.sm - SECTION_GAP },
});
