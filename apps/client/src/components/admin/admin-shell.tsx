import { ADMIN_GROUPS, adminGroupOf, adminPage, type AdminGroup, type AdminPage } from '@app/core';
import { Link, useRouter } from 'expo-router';
import {
  ArrowLeftIcon,
  HouseIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  InboxIcon,
  LayoutGridIcon,
  SendIcon,
  type LucideIcon,
} from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Segmented } from '@/components/segmented';
import { Wordmark } from '@/components/wordmark';
import { Chip } from '@/components/status-mark';
import { Meta } from '@/components/text';
import { TextButton } from '@/components/text-button';
import { FONT, MARK_RADIUS, RADIUS, RAIL, SPACE, TAP, useTheme, WIDE, ZZ_RAIL, ZZ_SLIM } from '@/theme';
import { IconButton } from '@/components/icon-button';
import { SignMark } from '@/components/wordmark';

/** SCRATCH: option A's button folds or opens the rail (the prototype reloads the page). */
function zzFold(to: string) {
  window.localStorage.setItem('zzRail', to);
  window.location.reload();
}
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
 * house's tabs are (Back to my house is at Overview's foot there). `aside` sits
 * down the right from WIDE (the owner's Ask Jonz, when it's open).
 */
export function AdminShell({ page, aside, children }: { page: AdminPage; aside?: ReactNode; children: ReactNode }) {
  const { colors } = useTheme();
  const wide = useWindowDimensions().width >= WIDE;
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

function AdminRail({ page }: { page: AdminPage }) {
  const words = useWords();
  const { colors, type } = useTheme();
  const insets = useSafeAreaInsets();
  if (ZZ_SLIM) {
    return (
      <View
        testID="admin-rail"
        style={[styles.rail, styles.slimRail, { paddingTop: insets.top + SPACE.lg, backgroundColor: colors.background, borderRightColor: colors.border }]}
      >
        <View style={styles.slimBrand}>
          <SignMark size={28} />
          <Chip label={words('admin.shell.owner')} />
        </View>
        {ZZ_RAIL === 'a-slim' ? (
          <IconButton icon={PanelLeftOpenIcon} label="Widen the side bar" onPress={() => zzFold('a')} testID="zz-fold" />
        ) : null}
        <View role="tablist" style={styles.slimItems}>
          {ADMIN_GROUPS.map((group) => {
            const Icon = GROUP_ICON[group.key];
            const self: AdminPage | undefined = (group.pages as readonly AdminPage[]).find((key) => adminPage(key).label === group.label) ?? (group.pages.length === 1 ? group.pages[0] : undefined);
            const pages: readonly AdminPage[] = (group.pages as readonly AdminPage[]).filter((key) => key !== self);
            const marked = adminGroupOf(page).key === group.key && self === page;
            const ink = marked ? colors.foreground : colors.mutedForeground;
            return (
              <View key={group.key}>
                <Link href={adminPage(group.pages[0]).path as never} asChild>
                  <Pressable role="tab" aria-selected={marked} style={styles.slimItem} testID={`admin-group-${group.key}`}>
                    {marked ? <View aria-hidden style={[styles.marker, styles.slimMarker, { backgroundColor: colors.hivis }]} /> : null}
                    <Icon size={24} color={ink} strokeWidth={2.5} aria-hidden />
                    <Text style={[type.tabLabel, { color: ink }]}>{group.label}</Text>
                  </Pressable>
                </Link>
                {pages.map((key) => {
                  const here = key === page;
                  return (
                    <Link key={key} href={adminPage(key).path as never} asChild>
                      <Pressable role="tab" aria-selected={here} style={styles.slimSub} testID={`admin-nav-${key}`}>
                        {here ? <View aria-hidden style={[styles.marker, styles.slimMarker, { backgroundColor: colors.hivis }]} /> : null}
                        <Text style={[type.tabLabel, { color: here ? colors.foreground : colors.mutedForeground, fontFamily: here ? FONT.bold : FONT.regular }]}>{adminPage(key).label}</Text>
                      </Pressable>
                    </Link>
                  );
                })}
              </View>
            );
          })}
        </View>
        <View style={styles.slimFoot}>
          <IconButton icon={ArrowLeftIcon} label={words('admin.shell.backToHouse')} href={'/' as never} testID="admin-to-house" />
        </View>
      </View>
    );
  }
  return (
    <View
      testID="admin-rail"
      style={[styles.rail, { paddingTop: insets.top + SPACE.lg, backgroundColor: colors.background, borderRightColor: colors.border }]}
    >
      <View style={styles.brand}>
        <Wordmark size={20} />
        <Chip label={words('admin.shell.owner')} />
        {ZZ_RAIL === 'a' ? (
          <View style={styles.fold}>
            <IconButton icon={PanelLeftCloseIcon} label="Narrow the side bar" onPress={() => zzFold('a-slim')} testID="zz-fold" />
          </View>
        ) : null}
      </View>
      <View role="tablist" style={styles.items}>
        {ADMIN_GROUPS.map((group) => {
          const Icon = GROUP_ICON[group.key];
          const open = adminGroupOf(page).key === group.key;
          // A tab named as one of its pages (Overview, Inbox) is that page; a one-page tab is its page.
          const self: AdminPage | undefined = (group.pages as readonly AdminPage[]).find((key) => adminPage(key).label === group.label) ?? (group.pages.length === 1 ? group.pages[0] : undefined);
          // Every other page shows beneath its tab, open or not, so nothing hides a level down.
          const pages: readonly AdminPage[] = (group.pages as readonly AdminPage[]).filter((key) => key !== self);
          const marked = open && self === page;
          return (
            <View key={group.key}>
              <Link href={adminPage(group.pages[0]).path as never} asChild>
                <Pressable
                  role="tab"
                  aria-selected={marked}
                  style={StyleSheet.flatten([styles.item, marked && { backgroundColor: colors.card }])}
                  testID={`admin-group-${group.key}`}
                >
                  {marked ? <View aria-hidden style={[styles.marker, { backgroundColor: colors.hivis }]} /> : null}
                  <Icon size={22} color={colors.foreground} strokeWidth={2.5} />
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
                      style={StyleSheet.flatten([styles.item, styles.sub, here && { backgroundColor: colors.card }])}
                      testID={`admin-nav-${key}`}
                    >
                      {here ? <View aria-hidden style={[styles.marker, { backgroundColor: colors.hivis }]} /> : null}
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
        {on ? <View aria-hidden style={[styles.tabMarker, { backgroundColor: colors.hivis }]} /> : null}
        <Icon size={24} color={ink} strokeWidth={2.5} aria-hidden />
        <Text style={[type.tabLabel, { color: ink }]}>{label}</Text>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  slimRail: { alignItems: 'center', paddingHorizontal: 0, gap: SPACE.lg },
  slimBrand: { alignItems: 'center', gap: SPACE.sm, marginBottom: SPACE.sm },
  slimItems: { gap: SPACE.sm, alignSelf: 'stretch' },
  slimItem: { minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: SPACE.xs },
  slimMarker: { top: SPACE.sm, bottom: SPACE.sm, borderTopRightRadius: MARK_RADIUS, borderBottomRightRadius: MARK_RADIUS },
  slimFoot: { marginTop: 'auto' },
  slimSub: { minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  fold: { marginLeft: 'auto', marginRight: -SPACE.sm, marginVertical: -SPACE.md },
  fill: { flex: 1, minWidth: 0 },
  row: { flex: 1, flexDirection: 'row' },
  rail: { width: RAIL, borderRightWidth: StyleSheet.hairlineWidth, paddingHorizontal: SPACE.md, paddingBottom: SPACE.lg },
  brand: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, paddingHorizontal: SPACE.md, marginBottom: SPACE.xl },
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
