import { focusManager } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { mySettings, saveSettings } from '@/api/account-settings';
import { authStorage } from '@/api/storage';

import { useSettings, useSettingsCaughtUp } from './account-settings';
import { useFollowSettings } from './follow-settings';

jest.mock('@/api/account-settings', () => ({ mySettings: jest.fn(), saveSettings: jest.fn(async () => undefined) }));

/** What a screen sees while someone (or no one) is signed in. */
function Probe({ userId }: { userId?: string }) {
  useFollowSettings(userId);
  const look = useSettings().look ?? 'system';
  return <Text testID="probe">{`${look} ${useSettingsCaughtUp() ? 'caught up' : 'waiting'}`}</Text>;
}

beforeEach(() => {
  jest.clearAllMocks();
  authStorage!.clear();
  jest.mocked(mySettings).mockResolvedValue({ look: 'dark' });
});

it("reads the account's settings once signed in, and again each time the app comes back", async () => {
  await render(<Probe userId="ava" />);
  expect(await screen.findByText('dark caught up')).toBeTruthy();
  jest.mocked(mySettings).mockResolvedValue({ look: 'light' });
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  expect(await screen.findByText('light caught up')).toBeTruthy();
  expect(saveSettings).not.toHaveBeenCalled();
});

it('waits, and reads nothing, while no one is signed in', async () => {
  await render(<Probe />);
  expect(screen.getByTestId('probe')).toHaveTextContent('system waiting');
  expect(mySettings).not.toHaveBeenCalled();
});

it('stops following on sign-out, keeping the look on this device', async () => {
  await render(<Probe userId="ava" />);
  expect(await screen.findByText('dark caught up')).toBeTruthy();
  await screen.rerender(<Probe />);
  expect(screen.getByTestId('probe')).toHaveTextContent('dark waiting');
});
