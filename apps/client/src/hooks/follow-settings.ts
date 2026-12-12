import { focusManager } from '@tanstack/react-query';
import { useEffect } from 'react';

import { mySettings, saveSettings } from '@/api/account-settings';
import { catchUp, linkAccount } from '@/hooks/account-settings';

/**
 * While someone is signed in, this device's settings and their account's
 * are one (hooks/account-settings.ts): caught up now, and each time the
 * app comes back to the front, so a change made on another device shows.
 */
export function useFollowSettings(userId: string | undefined): void {
  useEffect(() => {
    if (!userId) return;
    const unlink = linkAccount({ userId, read: mySettings, save: saveSettings });
    const follow = () => void catchUp().catch((reason: unknown) => console.warn('Reading your settings failed', reason));
    follow();
    const stop = focusManager.subscribe((focused) => {
      if (focused) follow();
    });
    return () => {
      stop();
      unlink();
    };
  }, [userId]);
}
