import { type Href } from 'expo-router';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useWindowDimensions } from 'react-native';

import { WIDE } from '@/theme';

/** The panel's width beside the page; a little less on a narrow laptop so the page keeps its room. */
const PANEL = 400;
const PANEL_SHARE = 0.36;

/** How wide the chat with Jonz is beside the page, in a window this wide. */
export function askPanelWidth(windowWidth: number): number {
  return Math.min(PANEL, windowWidth * PANEL_SHARE);
}

/** `canAsk`: whether this person may use the chat, so every page's bar carries the sparkles. */
export const AskPanelContext = createContext<{ open: boolean; setOpen: (open: boolean) => void; canAsk?: boolean } | null>(null);

/** Whether the chat with Jonz is open beside the page; the house layout holds it for every tab. */
export function AskPanelProvider({ canAsk = false, children }: { canAsk?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const value = useMemo(() => ({ open, setOpen, canAsk }), [open, canAsk]);
  return <AskPanelContext.Provider value={value}>{children}</AskPanelContext.Provider>;
}

/**
 * How a button opens the chat with Jonz: from WIDE it opens the panel beside
 * the page (the title bar's sparkles open and close it); on a phone or a
 * tablet it's the full-screen page, `/house/describe`.
 */
export function useAskJonz(mode: 'open' | 'toggle' = 'open'): { onPress: () => void } | { href: Href } {
  const panel = useContext(AskPanelContext);
  const wide = useWindowDimensions().width >= WIDE;
  if (!panel || !wide) return { href: '/house/describe' };
  return { onPress: () => panel.setOpen(mode === 'toggle' ? !panel.open : true) };
}

/** Whether the panel is open beside the page (never on a phone, where the chat is a page). */
export function useAskPanelOpen(): boolean {
  const panel = useContext(AskPanelContext);
  const wide = useWindowDimensions().width >= WIDE;
  return (panel?.open ?? false) && wide;
}
