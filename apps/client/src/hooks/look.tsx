import type { Look } from '@app/core';
import { useContext, type ReactNode } from 'react';

import { changeSettings, useSettings } from '@/hooks/account-settings';
import { LookContext } from '@/theme';

/** Day, Night, or the phone's own: your setting (hooks/account-settings.ts), the same on every device you sign in on. */
const chooseLook = (look: Look) => changeSettings({ look });

/** Holds the look for every screen. */
export function LookProvider({ children }: { children: ReactNode }) {
  const look = useSettings().look ?? 'system';
  return <LookContext.Provider value={look}>{children}</LookContext.Provider>;
}

/** The look chosen, and the way to choose another. */
export function useLook(): [Look, (look: Look) => void] {
  return [useContext(LookContext), chooseLook];
}
