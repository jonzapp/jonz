import type { AccountSettings } from '@app/core';
import { act } from '@testing-library/react-native';

import { authStorage } from '@/api/storage';
import { signedInWithSettings } from '@/testing/account-settings';

import { catchUp, changeSettings, currentSettings, linkAccount } from './account-settings';

/** What this device keeps: the copy, and whose it is. */
const kept = () => JSON.parse(authStorage!.getItem('jonz.settings')!) as { userId: string | null; settings: AccountSettings };

let signOut: () => void = () => undefined;

beforeEach(() => {
  authStorage!.clear();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  signOut();
  jest.restoreAllMocks();
});

it('keeps a change made signed out on this device only', () => {
  changeSettings({ look: 'dark' });
  expect(currentSettings()).toEqual({ look: 'dark' });
  expect(kept()).toEqual({ userId: null, settings: { look: 'dark' } });
});

it("takes the account's choices on sign-in, and saves the ones it hadn't from this device", async () => {
  changeSettings({ look: 'dark', railFolded: true });
  let save: jest.Mock;
  ({ save, signOut } = await signedInWithSettings({ look: 'light' }));
  expect(currentSettings()).toEqual({ look: 'light', railFolded: true });
  expect(kept().userId).toBe('me');
  expect(save).toHaveBeenCalledWith({ railFolded: true });
});

it('saves a change to the account of whoever is signed in', async () => {
  let save: jest.Mock;
  ({ save, signOut } = await signedInWithSettings({}));
  changeSettings({ look: 'dark' });
  await act(() => catchUp());
  expect(save).toHaveBeenCalledWith({ look: 'dark' });
});

it("saves a change the account missed (offline) before it's read again, so the account doesn't undo it", async () => {
  const save = jest.fn(async (_change: AccountSettings) => {
    if (save.mock.calls.length === 1) throw new Error('offline');
  });
  let saved: AccountSettings = {};
  signOut = linkAccount({ userId: 'me', read: async () => saved, save });
  changeSettings({ look: 'dark' });
  saved = { look: 'light' };
  await act(() => catchUp());
  expect(save).toHaveBeenNthCalledWith(2, { look: 'dark' });
});

it("doesn't give a new account what someone else had seen on this device, only what the screen shows", async () => {
  changeSettings({ look: 'dark', reminderOfferAnswered: true, toursSeen: ['today'] });
  ({ signOut } = await signedInWithSettings({}, 'first'));
  signOut();
  let save: jest.Mock;
  ({ save, signOut } = await signedInWithSettings({}, 'second'));
  expect(currentSettings()).toEqual({ look: 'dark' });
  expect(save).toHaveBeenCalledWith({ look: 'dark' });
});

it('starts from what this device kept before settings followed you', () => {
  authStorage!.setItem('theme', 'dark');
  authStorage!.setItem('rail', 'folded');
  authStorage!.setItem('jonz.reminderOffer', '1');
  authStorage!.setItem('jonz.closed-notices', JSON.stringify({ n1: '2026-11-01T09:00:00.000Z' }));
  expect(currentSettings()).toEqual({
    look: 'dark',
    railFolded: true,
    reminderOfferAnswered: true,
    closedNotices: { n1: '2026-11-01T09:00:00.000Z' },
  });
});

it("still holds a change this device can't keep", () => {
  jest.spyOn(authStorage!, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });
  changeSettings({ look: 'dark' });
  expect(currentSettings()).toEqual({ look: 'dark' });
});
