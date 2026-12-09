import { ADMIN_GROUPS, adminGroupOf, adminPage, type AdminGroup, type AdminPage } from '@app/core';
import { Link, useRouter } from 'expo-router';
import {
  ArrowLeftIcon,
  HouseIcon,
  InboxIcon,
  LayoutGridIcon,
  SendIcon,
  type LucideIcon,
} from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/icon-button';
import { Segmented } from '@/components/segmented';
import { FOLD_IN, FoldButton, RailFrame, SlimPlace } from '@/components/shell/rail';
import { ZZ_BAR, ZZ_SEL, ZzIcon, ZzTile } from '@/zz-sel';
import { SignMark, Wordmark } from '@/components/wordmark';
import { Chip } from '@/components/status-mark';
import { Meta } from '@/components/text';
import { TextButton } from '@/components/text-button';
import { FONT, MARK_RADIUS, RADIUS, SPACE, TAP, useTheme, WIDE } from '@/theme';
import { useFoldKey, useRailFolded } from '@/hooks/use-rail';
import { useWords } from '@/hooks/use-words';

/** Each tab's icon, on a phone's tabs and the laptop's side list. */
const GROUP_ICON: Record<AdminGroup, LucideIcon> = {
  overview: LayoutGridIcon,
  inbox: InboxIcon,
  houses: HouseIcon,
  send: SendIcon,
};

/** The tab bar's height above the home bar, so a toast clears it. */
export const ADMIN_TAB_BAR = 56;

/**
 * The owner's pages: a rail down the left from WIDE, as the house's, with
 * the wordmark and an Owner chip so it is never mistaken for a house, and
 * Back to my house at its foot; on a phone, tabs along the bottom, as the
 * house's tabs are (Back to my house is at Overview's foot there). The rail
 * folds as the house's does, one setting for both (`use-rail.ts`). `aside` sits
 * down the right from WIDE (the owner's Ask Jonz, when it's open).
 */
export function AdminShell({ page, aside, children }: { page: AdminPage; aside?: ReactNode; children: ReactNode }) {
  const { colors } = useTheme();
  const wide = useWindowDimensions().width >= WIDE;
  useFoldKey(wide);
  if (!wide) {
    return (
      <View style={[styles.fill, { backgroundColor: colors.background }]}>
        <View style={styles.fill}>{children}</View>
        <AdminTabs page={page} />
      </View>
    );
  }
  return (
    <View style={[styles.row, { backgroundColor: colors.background }]}>
      <AdminRail page={page} />
      <View style={styles.fill}>{children}</View>
      {aside}
    </View>
  );
}

/** A tab's own page, if it has one (Overview, Inbox, a one-page tab), and the pages listed beneath it. */
function groupPages(group: (typeof ADMIN_GROUPS)[number]): { self: AdminPage | undefined; pages: readonly AdminPage[] } {
  const all = group.pages as readonly AdminPage[];
  // A tab named as one of its pages (Overview, Inbox) is that page; a one-page tab is its page.
  const self = all.find((key) => adminPage(key).label === group.label) ?? (all.length === 1 ? all[0] : undefined);
  // Every other page shows beneath its tab, open or not, so nothing hides a level down.
  return { self, pages: all.filter((key) => key !== self) };
}

function AdminRail({ page }: { page: AdminPage }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const folded = useRailFolded();
  return (
    <RailFrame
      folded={folded}
      testID="admin-rail"
      style={[styles.rail, { paddingTop: insets.top + SPACE.lg, backgroundColor: colors.background, borderRightColor: colors.border }]}
    >
      {folded ? <SlimAdminRail page={page} /> : <OpenAdminRail page={page} />}
    </RailFrame>
  );
}

function OpenAdminRail({ page }: { page: AdminPage }) {
  const words = useWords();
  const { colors, type } = useTheme();
  return (
    <View style={styles.open}>
      <View style={styles.brand}>
        <Wordmark size={20} />
        <Chip label={words('admin.shell.owner')} />
        <View style={styles.fold}>
          <FoldButton folded={false} />
        </View>
      </View>
      <View role="tablist" style={styles.items}>
        {ADMIN_GROUPS.map((group) => {
          const Icon = GROUP_ICON[group.key];
          const { self, pages } = groupPages(group);
          const marked = adminGroupOf(page).key === group.key && self === page;
          return (
            <View key={group.key}>
              <Link href={adminPage(group.pages[0]).path as never} asChild>
                <Pressable
                  role="tab"
                  aria-selected={marked}
                  style={StyleSheet.flatten([styles.item, marked && ZZ_BAR && { backgroundColor: colors.card }])}
                  testID={`admin-group-${group.key}`}
                >
                  <ZzTile on={marked} x={0} />
                  {marked && ZZ_BAR ? <View aria-hidden style={[styles.marker, { backgroundColor: colors.hivis }]} /> : null}
                  <ZzIcon icon={Icon} size={22} on={marked} ink={colors.foreground} beside />
                  <Text style={[type.body, styles.label, { color: colors.foreground }]}>{group.label}</Text>
                </Pressable>
              </Link>
              {pages.map((key) => {
                const here = key === page;
                return (
                  <Link key={key} href={adminPage(key).path as never} asChild>
                    <Pressable
                      role="tab"
                      aria-selected={here}
                      style={StyleSheet.flatten([styles.item, styles.sub, ZZ_SEL === 'b' && { paddingLeft: SPACE.md + 22 + SPACE.md + 12 }, here && ZZ_BAR && { backgroundColor: colors.card }])}
                      testID={`admin-nav-${key}`}
                    >
                      <ZzTile on={here} x={0} />
                      {here && ZZ_BAR ? <View aria-hidden style={[styles.marker, { backgroundColor: colors.hivis }]} /> : null}
                      <Text style={[type.body, here && styles.label, { color: here ? colors.foreground : colors.mutedForeground }]}>
                        {adminPage(key).label}
                      </Text>
                    </Pressable>
                  </Link>
                );
              })}
            </View>
          );
        })}
      </View>
      <View style={styles.foot}>
        {/* The way back to the owner's own house: "/" opens it. */}
        <TextButton label={words('admin.shell.backToHouse')} icon={ArrowLeftIcon} href="/" align="start" testID="admin-to-house" />
        <Meta>{words('admin.shell.signedInWithCode')}</Meta>
      </View>
    </View>
  );
}

/**
 * The owner's rail folded: the sign over the Owner chip, the button that
 * unfolds it, then each tab's icon with its name under it and its pages as
 * small words beneath, and Back to my house as its arrow at the foot.
 */
function SlimAdminRail({ page }: { page: AdminPage }) {
  const words = useWords();
  return (
    <View style={styles.slim}>
      <View style={styles.slimBrand}>
        <SignMark size={28} />
        <Chip label={words('admin.shell.owner')} />
      </View>
      <FoldButton folded />
      <View role="tablist" style={styles.slimItems}>
        {ADMIN_GROUPS.map((group) => {
          const { self, pages } = groupPages(group);
          const marked = adminGroupOf(page).key === group.key && self === page;
          return (
            <View key={group.key}>
              <Link href={adminPage(group.pages[0]).path as never} asChild>
                <SlimPlace role="tab" aria-selected={marked} icon={GROUP_ICON[group.key]} label={group.label} on={marked} testID={`admin-group-${group.key}`} />
              </Link>
              {pages.map((key) => (
                <Link key={key} href={adminPage(key).path as never} asChild>
                  <SlimPlace role="tab" aria-selected={key === page} label={adminPage(key).label} on={key === page} small testID={`admin-nav-${key}`} />
                </Link>
              ))}
            </View>
          );
        })}
      </View>
      <View style={styles.slimFoot}>
        <IconButton icon={ArrowLeftIcon} label={words('admin.shell.backToHouse')} href="/" testID="admin-to-house" />
      </View>
    </View>
  );
}

/** On a phone: the owner's groups as tabs along the bottom, the current one ink with the hi-vis marker. */
function AdminTabs({ page }: { page: AdminPage }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const current = adminGroupOf(page).key;
  return (
    <View
      role="tablist"
      testID="admin-tabs"
      style={[styles.bar, { paddingBottom: insets.bottom, backgroundColor: colors.background, borderTopColor: colors.border }]}
    >
      {ADMIN_GROUPS.map((group) => (
        <AdminTab
          key={group.key}
          label={group.label}
          path={adminPage(group.pages[0]).path}
          icon={GROUP_ICON[group.key]}
          on={group.key === current}
          testID={`admin-tab-${group.key}`}
        />
      ))}
    </View>
  );
}

/**
 * On a phone, at the top of a page whose tab holds more than one (Overview,
 * Inbox, Send): a switch between them. Nothing on a laptop, where the open
 * tab's pages are listed beneath it.
 */
export function AdminSwitch({ page }: { page: AdminPage }) {
  const router = useRouter();
  const wide = useWindowDimensions().width >= WIDE;
  const group = adminGroupOf(page);
  if (wide || group.pages.length < 2) return null;
  return (
    <View style={styles.switch}>
      <Segmented
        label={group.label}
        options={group.pages.map((key) => ({ value: key, label: adminPage(key).label }))}
        value={page}
        onChange={(key) => router.navigate(adminPage(key).path as never)}
        equal
        testID="admin-switch"
      />
    </View>
  );
}

function AdminTab({ label, path, icon: Icon, on, testID }: { label: string; path: string; icon: LucideIcon; on: boolean; testID: string }) {
  const { colors, type } = useTheme();
  const ink = on ? colors.foreground : colors.mutedForeground;
  return (
    <Link href={path as never} asChild>
      <Pressable role="tab" aria-selected={on} style={styles.tab} testID={testID}>
        <ZzTile on={on} x={SPACE.xs} y={SPACE.xs} />
        {on && ZZ_BAR ? <View aria-hidden style={[styles.tabMarker, { backgroundColor: colors.hivis }]} /> : null}
        <ZzIcon icon={Icon} on={on} ink={ink} />
        <Text style={[type.tabLabel, { color: ink }]}>{label}</Text>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  row: { flex: 1, flexDirection: 'row' },
  rail: { borderRightWidth: StyleSheet.hairlineWidth, paddingBottom: SPACE.lg },
  open: { flex: 1, paddingHorizontal: SPACE.md },
  brand: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, paddingHorizontal: SPACE.md, marginBottom: SPACE.xl },
  // The fold button at the end of the brand's line, as far in from the edge as the house rail's (past both paddings).
  fold: { marginLeft: 'auto', marginRight: FOLD_IN - 2 * SPACE.md, marginVertical: -SPACE.md },
  slim: { flex: 1, alignItems: 'center', gap: SPACE.lg },
  slimBrand: { alignItems: 'center', gap: SPACE.sm },
  slimItems: { gap: SPACE.xs, alignSelf: 'stretch' },
  slimFoot: { marginTop: 'auto' },
  items: { gap: SPACE.xs },
  switch: { marginBottom: SPACE.xl },
  // A page under its open tab, its words lined up with the tab's.
  sub: { paddingLeft: SPACE.md + 22 + SPACE.md },
  item: {
    minHeight: TAP,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    paddingHorizontal: SPACE.md,
    borderRadius: RADIUS,
    overflow: 'hidden',
  },
  marker: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  label: { fontFamily: FONT.bold },
  foot: { marginTop: 'auto', paddingHorizontal: SPACE.md, alignItems: 'flex-start' },
  bar: { flexDirection: 'row', paddingHorizontal: SPACE.sm, borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: ADMIN_TAB_BAR, alignItems: 'center', justifyContent: 'center', gap: SPACE.xs },
  tabMarker: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    width: TAP,
    height: 3,
    borderBottomLeftRadius: MARK_RADIUS,
    borderBottomRightRadius: MARK_RADIUS,
  },
});
