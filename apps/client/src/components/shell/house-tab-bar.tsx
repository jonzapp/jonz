import { usePathname } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { CalendarDaysIcon, HouseIcon, ListChecksIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, SearchIcon, SettingsIcon, type LucideIcon } from 'lucide-react-native';
import { useContext } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CountBadge } from '@/components/badge';
import { CommandContext, RailSearch } from '@/components/shell/command';
import { IconButton } from '@/components/icon-button';
import { Meta, RowTitle } from '@/components/text';
import { TourSpot } from '@/components/tour/tour-spot';
import { useWords } from '@/hooks/use-words';
import { FONT, GUTTER, HAIR, INSET, MARK_RADIUS, RAIL, SPACE, TAP, useTheme, ZZ_RAIL, ZZ_SLIM } from '@/theme';

/** SCRATCH: option A's button folds or opens the rail (the prototype reloads the page). */
function zzFold(to: string) {
  window.localStorage.setItem('zzRail', to);
  window.location.reload();
}

/** The house's four places, in the order the tabs and the rail show them. */
type Place = 'today' | 'week' | 'house' | 'you';

const ICON: Record<Place, LucideIcon> = {
  today: ListChecksIcon,
  week: CalendarDaysIcon,
  house: HouseIcon,
  you: SettingsIcon,
};

/**
 * The icons in the J's own line: heavier than lucide's, with square ends and
 * round corners, as the mark's J is stroked (packages/core/src/mark.ts).
 */
const STROKE = { strokeWidth: 2.5, strokeLinecap: 'butt', strokeLinejoin: 'round' } as const;

/** What the rail says about the house; null until the house has been read. */
export interface ShellHouse {
  name: string;
  memberCount: number;
  /** A family: Today's badge counts kids' ticks waiting for your OK, not votes. */
  family?: boolean;
}

/**
 * The house's four places (Today, Week, House and Settings, your own
 * settings under a gear): tabs along the bottom of a phone, a rail down
 * the left from WIDE on the web, the same four either way, the rail's with
 * the house's name and Search (the command box, Ctrl K) over them. The current one
 * is ink with the 3pt hi-vis marker (amber's one job besides the primary
 * button); Today carries a badge counting the disputes waiting for your
 * vote, said in words to a screen reader.
 */
export function HouseTabBar({
  state,
  emitter,
  navigateToTab,
  insets,
  wide,
  house,
  toVote,
}: BottomTabBarProps & { wide: boolean; house: ShellHouse | null; toVote: number }) {
  const words = useWords(house?.family ? 'family' : undefined);
  const { colors, type } = useTheme();
  // The kitchen board fills the screen: no tabs for a kid to wander off through (the board A, 5 Dec).
  const onBoard = usePathname() === '/house/board';

  const places = state.routes.map((route, index) => {
    const place = route.name as Place;
    const focused = index === state.index;
    const Icon = ICON[place] ?? HouseIcon;
    const label = words(`common.section.${place}` as const);
    const badge = place === 'today' ? toVote : 0;
    const ink = focused ? colors.foreground : colors.mutedForeground;
    const onPress = () => {
      // A press on the current tab still goes out: House's stack goes back to its top.
      const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigateToTab(route.key);
    };
    const common = {
      role: 'tab' as const,
      'aria-selected': focused,
      accessibilityLabel: words('common.shell.tab', { label, toVote: badge }),
      testID: `tab-${place}`,
      onPress,
    };
    if (wide && ZZ_SLIM) {
      return (
        <Pressable key={route.key} {...common} style={styles.slimItem}>
          {focused ? <View aria-hidden style={[styles.railMarker, { backgroundColor: colors.hivis }]} /> : null}
          <View>
            <Icon size={24} color={ink} {...STROKE} aria-hidden />
            {badge > 0 ? (
              <View style={styles.badge}>
                <CountBadge count={badge} ring />
              </View>
            ) : null}
          </View>
          <Text style={[type.tabLabel, { color: ink }]}>{label}</Text>
        </Pressable>
      );
    }
    return wide ? (
      <Pressable key={route.key} {...common} style={styles.railItem}>
        {focused ? <View aria-hidden style={[styles.railMarker, { backgroundColor: colors.hivis }]} /> : null}
        <Icon size={24} color={ink} {...STROKE} aria-hidden />
        <Text style={[type.body, styles.railLabel, { color: ink }]}>{label}</Text>
        <CountBadge count={badge} />
      </Pressable>
    ) : (
      <Pressable key={route.key} {...common} style={styles.tab}>
        {focused ? <View aria-hidden style={[styles.marker, { backgroundColor: colors.hivis }]} /> : null}
        <View>
          <Icon size={24} color={ink} {...STROKE} aria-hidden />
          {badge > 0 ? (
            <View style={styles.badge}>
              <CountBadge count={badge} ring />
            </View>
          ) : null}
        </View>
        <Text style={[type.tabLabel, { color: ink }]}>{label}</Text>
      </Pressable>
    );
  });

  if (onBoard) return null;
  if (!wide) {
    return (
      <TourSpot id="shell.tabs">
        <View
          role="tablist"
          accessibilityLabel={words('common.shell.places')}
          style={[styles.bar, { paddingBottom: insets.bottom, backgroundColor: colors.background, borderTopColor: colors.border }]}
        >
          {places}
        </View>
      </TourSpot>
    );
  }

  if (ZZ_SLIM) {
    return (
      <View style={[styles.rail, styles.slimRail, { backgroundColor: colors.background, borderRightColor: colors.border }]}>
        {ZZ_RAIL === 'a-slim' ? (
          <IconButton icon={PanelLeftOpenIcon} label="Widen the side bar" onPress={() => zzFold('a')} testID="zz-fold" />
        ) : null}
        <SlimSearch />
        <TourSpot id="shell.tabs">
          <View role="tablist" accessibilityLabel={words('common.shell.places')} style={styles.slimItems}>
            {places}
          </View>
        </TourSpot>
      </View>
    );
  }

  return (
    <View style={[styles.rail, { backgroundColor: colors.background, borderRightColor: colors.border }]}>
      {house ? (
        <View style={ZZ_RAIL === 'a' ? styles.houseRow : undefined}>
          <View style={[styles.house, ZZ_RAIL === 'a' && styles.houseInRow]}>
            <RowTitle numberOfLines={2}>{house.name}</RowTitle>
            <Meta>{words('common.members', { count: house.memberCount })}</Meta>
          </View>
          {ZZ_RAIL === 'a' ? (
            <View style={styles.fold}>
              <IconButton icon={PanelLeftCloseIcon} label="Narrow the side bar" onPress={() => zzFold('a-slim')} testID="zz-fold" />
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={styles.search}>
        <RailSearch />
      </View>
      <TourSpot id="shell.tabs">
        <View role="tablist" accessibilityLabel={words('common.shell.places')} style={styles.railItems}>
          {places}
        </View>
      </TourSpot>
    </View>
  );
}

/** SCRATCH: the slim rail's search, a magnifier that opens the command box. */
function SlimSearch() {
  const show = useContext(CommandContext);
  if (!show) return null;
  return <IconButton icon={SearchIcon} label="Search (Ctrl K)" onPress={show} testID="rail-search" />;
}

const styles = StyleSheet.create({
  slimRail: { alignItems: 'center', gap: SPACE.lg, paddingTop: SPACE.lg },
  slimItems: { gap: SPACE.sm, alignSelf: 'stretch' },
  slimItem: { minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: SPACE.xs },
  houseRow: { flexDirection: 'row', alignItems: 'flex-start' },
  houseInRow: { flex: 1, paddingRight: 0, minWidth: 0 },
  fold: { marginTop: -SPACE.md, marginRight: SPACE.xs },
  bar: { flexDirection: 'row', paddingHorizontal: SPACE.sm, borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: SPACE.xs },
  marker: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    width: TAP,
    height: 3,
    borderBottomLeftRadius: MARK_RADIUS,
    borderBottomRightRadius: MARK_RADIUS,
  },
  badge: { position: 'absolute', top: -7, left: 14 },
  rail: {
    width: RAIL,
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingVertical: SPACE.xl,
    gap: SPACE.xl,
  },
  house: { paddingHorizontal: GUTTER + INSET - SPACE.sm, gap: HAIR },
  // The search box's magnifier lines up with the places' icons.
  search: { paddingHorizontal: GUTTER + INSET - SPACE.sm - SPACE.md },
  railItems: { gap: SPACE.xs },
  railItem: {
    minHeight: TAP,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    paddingHorizontal: GUTTER + INSET - SPACE.sm,
  },
  railMarker: {
    position: 'absolute',
    left: 0,
    top: SPACE.sm,
    bottom: SPACE.sm,
    width: 3,
    borderTopRightRadius: MARK_RADIUS,
    borderBottomRightRadius: MARK_RADIUS,
  },
  railLabel: { flex: 1, fontFamily: FONT.bold },
});
