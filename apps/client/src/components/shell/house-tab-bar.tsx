import { usePathname } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { CalendarDaysIcon, HouseIcon, ListChecksIcon, SettingsIcon, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CountBadge } from '@/components/badge';
import { RailSearch } from '@/components/shell/command';
import { FOLD_IN, FoldButton, RailFrame, SlimPlace } from '@/components/shell/rail';
import { Meta, RowTitle } from '@/components/text';
import { TourSpot } from '@/components/tour/tour-spot';
import { useFoldKey, useRailFolded } from '@/hooks/use-rail';
import { useWords } from '@/hooks/use-words';
import { ZZ_BAR, ZZ_SEL, ZzIcon, ZzTile } from '@/zz-sel';
import { FONT, GUTTER, HAIR, INSET, MARK_RADIUS, SPACE, TAP, useTheme } from '@/theme';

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
 * vote, said in words to a screen reader. The rail folds to its icons with
 * their names under them, as the phone's tabs show them (the button beside
 * the house's name, or Ctrl B), and stays as it was left on this device.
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
  const folded = useRailFolded() && wide;
  useFoldKey(wide && !onBoard);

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
    if (folded) return <SlimPlace key={route.key} {...common} icon={Icon} label={label} on={focused} badge={badge} stroke={STROKE} />;
    return wide ? (
      <Pressable key={route.key} {...common} style={styles.railItem}>
        <ZzTile on={focused} x={SPACE.md} />
        {focused && ZZ_BAR ? <View aria-hidden style={[styles.railMarker, { backgroundColor: colors.hivis }]} /> : null}
        <ZzIcon icon={Icon} on={focused} ink={ink} stroke={STROKE} beside />
        <Text style={[type.body, styles.railLabel, { color: ink }]}>{label}</Text>
        <CountBadge count={badge} />
      </Pressable>
    ) : (
      <Pressable key={route.key} {...common} style={[styles.tab, ZZ_SEL === 'b' && { minHeight: 64 }]}>
        <ZzTile on={focused} x={SPACE.xs} y={SPACE.xs} />
        {focused && ZZ_BAR ? <View aria-hidden style={[styles.marker, { backgroundColor: colors.hivis }]} /> : null}
        <View>
          <ZzIcon icon={Icon} on={focused} ink={ink} stroke={STROKE} />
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

  const tabs = (
    <TourSpot id="shell.tabs">
      <View role="tablist" accessibilityLabel={words('common.shell.places')} style={folded ? styles.slimItems : styles.railItems}>
        {places}
      </View>
    </TourSpot>
  );
  return (
    <WideRail folded={folded} house={house}>
      {tabs}
    </WideRail>
  );
}

/** The rail on a laptop: the house's name, the fold button and Search over its places, or folded, their icons. */
function WideRail({ folded, house, children }: { folded: boolean; house: ShellHouse | null; children: ReactNode }) {
  const words = useWords(house?.family ? 'family' : undefined);
  const { colors } = useTheme();
  return (
    <RailFrame folded={folded} testID="house-rail" style={[styles.rail, { backgroundColor: colors.background, borderRightColor: colors.border }]}>
      {folded ? (
        <View style={[styles.slim, ZZ_SEL !== '' && { alignItems: 'stretch' }]}>
          <View style={{ alignItems: 'center' }}>
            <FoldButton folded />
          </View>
          <View style={{ alignItems: 'center' }}>
            <RailSearch slim />
          </View>
          {children}
        </View>
      ) : (
        <View style={styles.open}>
          <View style={styles.top}>
            {house ? (
              <View style={styles.house}>
                <RowTitle numberOfLines={2}>{house.name}</RowTitle>
                <Meta>{words('common.members', { count: house.memberCount })}</Meta>
              </View>
            ) : null}
            <View style={styles.fold}>
              <FoldButton folded={false} />
            </View>
          </View>
          <View style={styles.search}>
            <RailSearch />
          </View>
          {children}
        </View>
      )}
    </RailFrame>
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
  rail: { borderRightWidth: StyleSheet.hairlineWidth },
  open: { paddingVertical: SPACE.xl, gap: SPACE.xl },
  // The house's name, and the fold button at the end of its first line, its glyph as far in from the edge as the name.
  top: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: GUTTER + INSET - SPACE.sm, paddingRight: FOLD_IN },
  house: { flex: 1, minWidth: 0, gap: HAIR },
  fold: { marginLeft: 'auto', marginTop: -SPACE.md },
  // Folded: the fold button where it was (a line above the icons), then Search's magnifier and the places.
  slim: { paddingTop: SPACE.xl - SPACE.md, paddingBottom: SPACE.xl, gap: SPACE.lg, alignItems: 'center' },
  slimItems: { gap: SPACE.sm, alignSelf: 'stretch' },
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
