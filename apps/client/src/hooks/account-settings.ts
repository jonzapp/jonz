import { readSettings, settingsOnSignIn, type AccountSettings, type DeviceSettings } from '@app/core';
import { useSyncExternalStore } from 'react';

import { authStorage } from '@/api/storage';

/**
 * Your settings (packages/core account-settings.ts) as this device knows
 * them, one store for every screen. A copy is kept here, so the app opens
 * in your look at once and has it signed out too; your account keeps the
 * same, and wins when you sign in or come back to the app, so every device
 * agrees. A change goes to both. Which account, and how to reach it, is
 * handed in while someone is signed in (hooks/follow-settings.ts), so a
 * screen that only reads a setting needs nothing from the network.
 */
const KEY = 'jonz.settings';

/** Where this device kept each one before they were on accounts: read once, into the copy. */
const OLD_KEYS = { look: 'theme', railFolded: 'rail', reminderOfferAnswered: 'jonz.reminderOffer', closedNotices: 'jonz.closed-notices' } as const;

/** Whose account this device follows while they're signed in, and how it reads and saves theirs. */
export interface AccountLink {
  userId: string;
  read: () => Promise<AccountSettings | null>;
  save: (change: AccountSettings) => Promise<void>;
}

let copy: DeviceSettings | null = null;
/** What was stored when the copy was read. */
let copyRead: string | null = null;
/** Who's signed in: a change is saved to their account too. */
let account: AccountLink | null = null;
/** Whose account this device has caught up with since they signed in. Until then, Today's offers wait. */
let caughtUp: string | null = null;
/** Changes made here, counted, so a read that crossed one is read again. */
let changes = 0;
/** The saves, one after another, in the order the changes were made. */
let saving: Promise<void> = Promise.resolve();
/** Changes that couldn't reach the account (offline, say), saved before it's read again. */
let unsaved: AccountSettings = {};
const listeners = new Set<() => void>();

function stored(key: string): string | null {
  try {
    return authStorage?.getItem(key) ?? null;
  } catch {
    // Storage that can't be read (a private window) is the same as nothing kept.
    return null;
  }
}

function parsed(raw: string | null): unknown {
  try {
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    // A copy that doesn't read is no copy.
    return null;
  }
}

function fromOldKeys(): AccountSettings {
  const rail = stored(OLD_KEYS.railFolded);
  return readSettings({
    look: stored(OLD_KEYS.look) ?? undefined,
    railFolded: rail === null ? undefined : rail === 'folded',
    reminderOfferAnswered: stored(OLD_KEYS.reminderOfferAnswered) === null ? undefined : true,
    closedNotices: parsed(stored(OLD_KEYS.closedNotices)) ?? undefined,
  });
}

/** What's stored now: the copy, or before there was one, the old keys. A change to it means the copy is read again. */
function storedNow(): string {
  return stored(KEY) ?? `old:${Object.values(OLD_KEYS).map(stored).join('|')}`;
}

function readCopy(raw: string): DeviceSettings {
  const saved = raw.startsWith('old:') ? null : parsed(raw);
  if (!saved || typeof saved !== 'object') return { userId: null, settings: fromOldKeys() };
  const { userId, settings } = saved as { userId?: unknown; settings?: unknown };
  return { userId: typeof userId === 'string' ? userId : null, settings: readSettings(settings) };
}

/**
 * The copy, read once and held until what's stored changes. Storage that
 * can't be written (private browsing) leaves what's stored as it was, so
 * the copy held here stands until the app closes.
 */
function deviceCopy(): DeviceSettings {
  const raw = storedNow();
  if (copy === null || raw !== copyRead) {
    copy = readCopy(raw);
    copyRead = raw;
  }
  return copy;
}

function notify() {
  listeners.forEach((listener) => listener());
}

function keep(next: DeviceSettings) {
  try {
    authStorage?.setItem(KEY, JSON.stringify(next));
  } catch {
    // Not kept here (private browsing, say): they still hold until the app closes, and on the account.
  }
  copy = next;
  copyRead = storedNow();
  notify();
}

function save(change: AccountSettings): Promise<void> {
  saving = saving
    .then(() => account?.save(change))
    .catch((reason: unknown) => {
      unsaved = { ...unsaved, ...change };
      console.warn('Saving your settings failed', reason);
    });
  return saving;
}

/** Change these settings here, and on the account of whoever is signed in. */
export function changeSettings(change: AccountSettings): void {
  const now = deviceCopy();
  changes += 1;
  keep({ ...now, settings: { ...now.settings, ...change } });
  if (account) void save(change);
}

/** The settings now, for code that runs outside a screen (a key press). */
export function currentSettings(): AccountSettings {
  return deviceCopy().settings;
}

/** Follow this account while they're signed in: changes are saved to it. Returns the way to stop. */
export function linkAccount(link: AccountLink): () => void {
  account = link;
  return () => {
    if (account !== link) return;
    account = null;
    caughtUp = null;
    unsaved = {};
    notify();
  };
}

/** Catch this device up with the account: its settings win, and what it hadn't got is saved to it. */
export async function catchUp(): Promise<void> {
  const link = account;
  if (!link) return;
  await saving;
  if (Object.keys(unsaved).length > 0) {
    const waiting = unsaved;
    await link.save(waiting);
    unsaved = {};
  }
  const before = changes;
  const saved = await link.read();
  if (account !== link) return;
  // Changed here while it was being read: read it again once that's saved.
  if (changes !== before) return catchUp();
  const { settings, toSave } = settingsOnSignIn(deviceCopy(), saved, link.userId);
  caughtUp = link.userId;
  keep({ userId: link.userId, settings });
  if (Object.keys(toSave).length > 0) await save(toSave);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Your settings as this device has them. */
export function useSettings(): AccountSettings {
  return useSyncExternalStore(subscribe, currentSettings, currentSettings);
}

const isCaughtUp = () => account !== null && caughtUp === account.userId;

/** Whether this device has your account's settings yet, since you signed in: what's been answered elsewhere waits on it. */
export function useSettingsCaughtUp(): boolean {
  return useSyncExternalStore(subscribe, isCaughtUp, isCaughtUp);
}
