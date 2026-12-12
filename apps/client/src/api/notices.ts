import { NoticesResponse, type Notice } from '@app/core';

import { apiBase } from './base';
import { authStorage } from './storage';

// The notices at the top of the app (packages/core/src/notices.ts). Anyone
// may read them, signed in or not, so the call carries no token. The last
// answer is kept on the device, so a notice still shows when nothing can be
// reached. Which ones you've closed are your settings (hooks/account-settings.ts).

const LAST_KEY = 'jonz.notices';

/** GET /api/notices. Throws when the API can't be reached or answers with an error. */
export async function fetchNotices(): Promise<Notice[]> {
  const response = await fetch(`${apiBase()}/api/notices`);
  if (!response.ok) throw new Error(`notices ${response.status}`);
  const { notices } = NoticesResponse.parse(await response.json());
  remember(LAST_KEY, notices);
  return notices;
}

/** The notices this device last saw, for while nothing can be reached. */
export function lastNotices(): Notice[] {
  const saved = NoticesResponse.shape.notices.safeParse(recall(LAST_KEY));
  return saved.success ? saved.data : [];
}

function recall(key: string): unknown {
  try {
    const raw = authStorage?.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function remember(key: string, value: unknown) {
  try {
    authStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Not kept (private browsing, say); the banner still works until the app closes.
  }
}
