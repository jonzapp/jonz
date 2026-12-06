import { usePathname } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { CalendarDaysIcon, HouseIcon, ListChecksIcon, SettingsIcon, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CountBadge } from '@/components/badge';
import { RailSearch } from '@/components/shell/command';
import { Meta, RowTitle } from '@/components/text';
import { TourSpot } from '@/components/tour/tour-spot';
import { useWords } from '@/hooks/use-words';
import { FONT, GUTTER, HAIR, INSET, MARK_RADIUS, RAIL, SPACE, TAP, useTheme } from '@/theme';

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

  return (
    <View style={[styles.rail, { backgroundColor: colors.background, borderRightColor: colors.border }]}>
      {house ? (
        <View style={styles.house}>
          <RowTitle numberOfLines={2}>{house.name}</RowTitle>
          <Meta>{words('common.members', { count: house.memberCount })}</Meta>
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

const styles = StyleSheet.create({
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
