import { wordsFor } from '@app/core';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { Text } from 'react-native';

import { loadHouse } from '@/api/board';
import { handOver, removeMember } from '@/api/settings';
import { loadStake } from '@/api/stake';
import { useHouse } from '@/hooks/use-house';
import { snapshot } from '@/testing/house';
import { renderPages } from '@/testing/pages';

import { LeaveSection } from './leave-section';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn() }));
jest.mock('@/api/settings', () => ({ removeMember: jest.fn(), handOver: jest.fn() }));
jest.mock('@/api/stake', () => ({ loadStake: jest.fn() }));
jest.mock('@/api/supabase', () => ({ supabase: {} }));

const mockMembership = { refresh: jest.fn() };
jest.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ refresh: mockMembership.refresh }),
}));

/** Leaving on its own, once the house is read, with Privacy standing in as its name. */
async function open() {
  function Host() {
    const { view } = useHouse('h1', 'priya');
    return view ? <LeaveSection houseId="h1" userId="priya" view={view} /> : null;
  }
  await renderPages({ 'house/index': Host, privacy: () => <Text>Privacy page</Text>, terms: () => <Text>Terms page</Text> }, '/house');
  await screen.findByTestId('leave-section');
}

/** Opens Leave's sheet and, unless told not to, types the house's name as its confirm asks. */
async function ask({ type = true } = {}) {
  await fireEvent.press(within(screen.getByTestId('leave-row')).getByRole('button', { name: words('house.lower.leaveButton') }));
  const sheet = within(screen.getByTestId('leave-sheet'));
  if (type) await fireEvent.changeText(sheet.getByTestId('leave-name'), ' flat 3 ');
  return sheet;
}

/** The Stake as House reads it, with what matters here: your share so far, and the settle-ups. */
const stake = (received: number, transfers: { from: string; to: string; amount: number }[]) => ({
  month: '2026-10',
  projection: [
    { userId: 'priya', forfeitedRaw: 0, forfeited: 0, received, net: received },
    { userId: 'sam', forfeitedRaw: received, forfeited: received, received: 0, net: -received },
  ],
  transfers,
});

/** Sam is an admin too, so Priya isn't the only one and can go. */
const twoAdmins = () => snapshot({ members: snapshot().members.map((m) => ({ ...m, role: 'admin' as const })) });

beforeEach(() => {
  jest.clearAllMocks();
  (loadHouse as jest.Mock).mockResolvedValue(twoAdmins());
  (loadStake as jest.Mock).mockResolvedValue(stake(333, [{ from: 'sam', to: 'priya', amount: 450 }]));
  (removeMember as jest.Mock).mockResolvedValue(undefined);
  mockMembership.refresh.mockResolvedValue(undefined);
});

it('is one Leave section: your moving-out day first, then leaving and deleting your account edged in hazard', async () => {
  await open();
  const zone = within(screen.getByTestId('you-danger-zone'));
  expect(zone.getByRole('header', { name: words('people.delete.leave') })).toBeOnTheScreen();
  expect(zone.queryByRole('header', { name: words('house.danger.label') })).toBeNull();
  expect(zone.getByTestId('to-moving')).toHaveTextContent(new RegExp(`${words('house.moving.row')}.*${words('house.moving.notPlanned')}`));
  const ids = zone.getAllByTestId(/^(to-moving|leave-row|to-delete-account-row)$/).map((r) => r.props.testID);
  expect(ids).toEqual(['to-moving', 'leave-row', 'to-delete-account-row']);
  const row = within(zone.getByTestId('leave-row'));
  expect(row.getByText(words('house.lower.leave', { house: 'Flat 3' }))).toBeOnTheScreen();
  expect(row.getByText(words('house.lower.leaveMeta'))).toBeOnTheScreen();
  expect(row.getByRole('button', { name: words('house.lower.leaveButton') })).toBeOnTheScreen();
  expect(within(zone.getByTestId('to-delete-account-row')).getByRole('button', { name: words('people.delete.button') })).toBeOnTheScreen();
});

it('says your moving-out day once planned', async () => {
  const base = twoAdmins();
  (loadHouse as jest.Mock).mockResolvedValue({ ...base, members: base.members.map((m) => (m.userId === 'priya' ? { ...m, movingOutOn: '2026-11-11' } : m)) });
  await open();
  expect(screen.getByTestId('to-moving')).toHaveTextContent(/Wed 11 Nov/);
});

it('asks first, saying what leaving costs in money', async () => {
  await open();
  await waitFor(() => expect(loadStake).toHaveBeenCalled());
  const sheet = await ask();
  expect(sheet.getByRole('header', { name: words('house.lower.leaveAsk', { house: 'Flat 3' }) })).toBeOnTheScreen();
  expect(
    await sheet.findByText('You’ll lose the £3.33 coming to you from October’s forfeits, and Sam still owes you £4.50.'),
  ).toBeOnTheScreen();
  expect(removeMember).not.toHaveBeenCalled();
});

it("says it costs nothing when you're square, and that the last one out leaves the house empty", async () => {
  (loadHouse as jest.Mock).mockResolvedValue(snapshot({ members: snapshot().members.slice(0, 1) }));
  (loadStake as jest.Mock).mockResolvedValue(stake(0, []));
  await open();
  await waitFor(() => expect(loadStake).toHaveBeenCalled());
  const sheet = await ask();
  expect(await sheet.findByText(`${words('house.lower.costsNothing')} ${words('house.lower.lastOne')}`)).toBeOnTheScreen();
  expect(sheet.getByTestId('confirm')).toBeEnabled();
});

it("lets the only admin leave by picking who looks after the house", async () => {
  (loadHouse as jest.Mock).mockResolvedValue(snapshot());
  await open();
  await waitFor(() => expect(loadStake).toHaveBeenCalled());
  const sheet = await ask();
  expect(sheet.getByText(new RegExp(words('house.leave.lastAdmin')))).toBeOnTheScreen();
  // Nothing to press until someone is picked.
  expect(sheet.queryByTestId('confirm')).toBeNull();
  const [first] = sheet.getAllByTestId('heir');
  await fireEvent.press(first);
  const name = first.props.accessibilityLabel as string;
  await fireEvent.press(sheet.getByRole('button', { name: words('house.leave.handOver', { name: name.split(' ')[0] }) }));
  await waitFor(() => expect(handOver).toHaveBeenCalledWith('h1', expect.any(String)));
  expect(removeMember).not.toHaveBeenCalled();
});

it('says nothing about money until the Stake is read', async () => {
  let answer: (value: unknown) => void = () => undefined;
  (loadStake as jest.Mock).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  await open();
  const sheet = await ask();
  expect(sheet.getByText(words('house.lower.costReading'))).toBeOnTheScreen();
  expect(sheet.queryByText(words('house.lower.costsNothing'))).toBeNull();
  answer(stake(0, [{ from: 'sam', to: 'priya', amount: 120 }]));
  expect(await sheet.findByText('Sam still owes you £1.20.')).toBeOnTheScreen();
});

it("says when it can't read what leaving costs, and reads the Stake again when asked again", async () => {
  (loadStake as jest.Mock).mockRejectedValue(new Error('offline'));
  await open();
  await waitFor(() => expect(loadStake).toHaveBeenCalled());
  let sheet = await ask();
  expect(await sheet.findByText(words('house.lower.costUnread'))).toBeOnTheScreen();
  expect(sheet.queryByText(words('house.lower.costsNothing'))).toBeNull();
  // Leaving is still yours to do.
  expect(sheet.getByTestId('confirm')).toBeEnabled();
  await fireEvent.press(sheet.getByTestId('cancel'));
  await waitFor(() => expect(screen.queryByTestId('leave-sheet')).toBeNull());
  (loadStake as jest.Mock).mockResolvedValue(stake(333, [{ from: 'sam', to: 'priya', amount: 450 }]));
  sheet = await ask();
  expect(await sheet.findByText(/Sam still owes you £4\.50/)).toBeOnTheScreen();
  expect(sheet.queryByTestId('leave-retry')).toBeNull();
});

it("reads the Stake again from the sheet, when it couldn't", async () => {
  (loadStake as jest.Mock).mockRejectedValue(new Error('offline'));
  await open();
  const sheet = await ask();
  expect(await sheet.findByText(words('house.lower.costUnread'))).toBeOnTheScreen();
  const retry = sheet.getByRole('button', { name: words('common.shell.retry') });
  let answer: (value: unknown) => void = () => undefined;
  (loadStake as jest.Mock).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const asked = (loadStake as jest.Mock).mock.calls.length;
  await fireEvent.press(retry);
  expect(loadStake).toHaveBeenCalledTimes(asked + 1);
  // While it reads, the sheet says so, and there's nothing to press again.
  expect(await sheet.findByText(words('house.lower.costReading'))).toBeOnTheScreen();
  expect(sheet.queryByTestId('leave-retry')).toBeNull();
  answer(stake(0, [{ from: 'sam', to: 'priya', amount: 120 }]));
  expect(await sheet.findByText('Sam still owes you £1.20.')).toBeOnTheScreen();
  expect(sheet.queryByTestId('leave-retry')).toBeNull();
});

const settleFirst = `You still owe Sam £1.20. ${words('house.lower.settleFirst')}`;

it('waits while you still owe from forfeits already split: says what and to settle up first, with only Cancel', async () => {
  (loadStake as jest.Mock).mockResolvedValue(stake(333, [{ from: 'priya', to: 'sam', amount: 120 }]));
  await open();
  await waitFor(() => expect(loadStake).toHaveBeenCalled());
  const sheet = await ask({ type: false });
  expect(await sheet.findByText(settleFirst)).toBeOnTheScreen();
  expect(sheet.queryByTestId('leave-name')).toBeNull();
  expect(sheet.queryByTestId('confirm')).toBeNull();
  await fireEvent.press(sheet.getByTestId('cancel'));
  await waitFor(() => expect(screen.queryByTestId('leave-sheet')).toBeNull());
  expect(removeMember).not.toHaveBeenCalled();
});

it('waits the same for the only admin, with nobody to pick yet', async () => {
  (loadHouse as jest.Mock).mockResolvedValue(snapshot());
  (loadStake as jest.Mock).mockResolvedValue(stake(0, [{ from: 'priya', to: 'sam', amount: 120 }]));
  await open();
  await waitFor(() => expect(loadStake).toHaveBeenCalled());
  const sheet = await ask({ type: false });
  expect(await sheet.findByText(settleFirst)).toBeOnTheScreen();
  expect(sheet.queryByTestId('hand-over')).toBeNull();
  expect(sheet.queryByTestId('confirm')).toBeNull();
  expect(handOver).not.toHaveBeenCalled();
});

it('leaves once you confirm, and lets the guard move you on', async () => {
  await open();
  const sheet = await ask();
  await fireEvent.press(sheet.getByTestId('confirm'));
  expect(removeMember).toHaveBeenCalledWith('h1', 'priya');
  await waitFor(() => expect(mockMembership.refresh).toHaveBeenCalledTimes(1));
});

it("says why you can't leave, where you asked", async () => {
  (removeMember as jest.Mock).mockRejectedValue(new Error('Make someone else an admin before you leave.'));
  await open();
  const sheet = await ask();
  await fireEvent.press(sheet.getByTestId('confirm'));
  expect(await sheet.findByRole('alert')).toHaveTextContent('Make someone else an admin before you leave.');
  expect(mockMembership.refresh).not.toHaveBeenCalled();
});

it("waits for the house's name to be typed, as the resets do", async () => {
  await open();
  const sheet = await ask({ type: false });
  expect(sheet.getByText(words('house.lower.leaveTypeName'))).toBeOnTheScreen();
  expect(sheet.getByTestId('confirm')).toBeDisabled();
  await fireEvent.changeText(sheet.getByTestId('leave-name'), 'Flat');
  expect(sheet.getByTestId('confirm')).toBeDisabled();
  await fireEvent.changeText(sheet.getByTestId('leave-name'), 'Flat 3');
  expect(sheet.getByTestId('confirm')).toBeEnabled();
  expect(removeMember).not.toHaveBeenCalled();
});

it('stays when you cancel', async () => {
  await open();
  const sheet = await ask();
  await fireEvent.press(sheet.getByTestId('cancel'));
  await waitFor(() => expect(screen.queryByTestId('leave-sheet')).toBeNull());
  expect(removeMember).not.toHaveBeenCalled();
});

it('says Jonz never moves money, and leads to Privacy', async () => {
  await open();
  expect(screen.getByText(words('house.lower.noMoney'))).toBeOnTheScreen();
  // The links are the same size as the words beside them (Meta, 14).
  for (const label of [words('house.lower.noMoney'), words('house.lower.privacy'), words('house.lower.terms')]) {
    expect(screen.getByText(label)).toHaveStyle({ fontSize: 14 });
  }
  await fireEvent.press(screen.getByRole('link', { name: words('house.lower.privacy') }));
  expect(screen).toHavePathname('/privacy');
  expect(screen.getByText('Privacy page')).toBeOnTheScreen();
});

it('leads to the Terms', async () => {
  await open();
  await fireEvent.press(screen.getByRole('link', { name: words('house.lower.terms') }));
  expect(screen).toHavePathname('/terms');
  expect(screen.getByText('Terms page')).toBeOnTheScreen();
});
