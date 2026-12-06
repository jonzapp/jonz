import { usePathname } from 'expo-router';
import { XIcon } from 'lucide-react-native';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SlidePanel } from '@/components/slide-panel';
import { Lead, Meta } from '@/components/text';
import { AskPanelContext } from '@/hooks/use-ask-jonz';
import { GUTTER, INSET, PANEL, RADIUS, RAIL, SECTION_GAP, SPACE, TAP, TITLE_BAR, useTheme, WIDE, WORKSPACE_MIN } from '@/theme';
import { useWords } from '@/hooks/use-words';

/** What a panel down the right shows: its title, an optional line under it, and its content. */
export interface PanelContent {
  title: string;
  description?: string;
  content: ReactNode;
  testID?: string;
}

interface Workspace {
  /** Opens a panel down the right in place of a sheet, or null where there's no room (a phone). */
  panel: { open: (content: PanelContent) => void; close: () => void } | null;
}

const WorkspaceContext = createContext<Workspace>({ panel: null });

/** Where House's pages stand on a laptop: with a panel down the right for a John's details. */
export function useHouseWorkspace(): Workspace {
  return useContext(WorkspaceContext);
}

/**
 * House on a laptop: the page, and a panel down the right where a page
 * opens what a phone puts in a sheet (a John's details), so the page stays
 * in view and the next John is one click away. The panel slides in and out
 * from the window's edge, pushing the page over (`SlidePanel`). House's own page leads to
 * the rest, each with its way back, as on a phone. The House tab measures
 * itself, so a narrow window (or the chat with Jonz beside it) keeps the
 * phone's sheets.
 */
export function HouseWorkspace({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const windowWidth = useWindowDimensions().width;
  const wide = windowWidth >= WIDE;
  // Until the tab has measured itself, the window less the rail.
  const [width, setWidth] = useState<number | null>(null);
  // What the panel shows, kept while it slides away after it's closed.
  const [panel, setPanel] = useState<PanelContent | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const pathname = usePathname();
  const roomy = wide && (width ?? windowWidth - RAIL) >= WORKSPACE_MIN;
  // One panel down the right at a time: opening a John closes the chat with Jonz, and opening the chat closes the John.
  const ask = useContext(AskPanelContext);
  const askOpen = ask?.open ?? false;
  const closeAsk = ask?.setOpen;

  // A panel belongs to the page that opened it.
  const [openedOn, setOpenedOn] = useState(pathname);
  if (panelOpen && (openedOn !== pathname || askOpen)) setPanelOpen(false);

  const value = useMemo<Workspace>(
    () => ({
      panel: roomy
        ? {
            open: (content) => {
              closeAsk?.(false);
              setOpenedOn(pathname);
              setPanel(content);
              setPanelOpen(true);
            },
            close: () => setPanelOpen(false),
          }
        : null,
    }),
    [roomy, pathname, closeAsk],
  );

  return (
    <WorkspaceContext.Provider value={value}>
      <View
        style={styles.row}
        testID="house-workspace"
        onLayout={wide ? (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width) : undefined}
      >
        <View style={styles.page}>{children}</View>
        <SlidePanel open={roomy && panelOpen && panel !== null} width={PANEL}>
          {panel ? <SidePanel content={panel} onClose={() => setPanelOpen(false)} border={colors.border} /> : null}
        </SlidePanel>
      </View>
    </WorkspaceContext.Provider>
  );
}

/**
 * A panel down the right of House's pages: its title and a close button in
 * a bar as tall as the title bar, the line under it, then the content,
 * which scrolls. Escape closes it on the web, as it closes a sheet.
 */
function SidePanel({ content, onClose, border }: { content: PanelContent; onClose: () => void; border: string }) {
  const words = useWords();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <View
      accessibilityRole="complementary"
      accessibilityLabel={content.title}
      testID={content.testID ?? 'side-panel'}
      style={[styles.panel, { borderLeftColor: border, backgroundColor: colors.background, paddingTop: insets.top }]}
    >
      <View style={[styles.panelBar, { borderBottomColor: colors.border }]}>
        <Lead header numberOfLines={1} style={styles.panelTitle}>
          {content.title}
        </Lead>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={words('house.lower.closePanel')}
          onPress={onClose}
          testID="side-panel-close"
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        >
          <XIcon size={22} color={colors.foreground} aria-hidden />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.panelBody}>
        {content.description ? <Meta style={styles.panelLine}>{content.description}</Meta> : null}
        {content.content}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row' },
  page: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  panel: { flex: 1, borderLeftWidth: StyleSheet.hairlineWidth },
  panelBar: {
    minHeight: TITLE_BAR,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    paddingLeft: GUTTER + INSET,
    paddingRight: SPACE.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  panelTitle: { flex: 1, minWidth: 0 },
  close: { width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS },
  panelBody: { paddingHorizontal: GUTTER, paddingTop: GUTTER, paddingBottom: SECTION_GAP, gap: SECTION_GAP },
  panelLine: { paddingHorizontal: INSET },
});
