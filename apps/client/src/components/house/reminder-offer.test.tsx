import { wordsFor } from '@app/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { reminderSupport, remindersOn, turnRemindersOn } from '@/api/push';
import { useTour } from '@/components/tour/tour-context';
import { LookProvider } from '@/hooks/look';

import { ReminderOffer } from './reminder-offer';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/push', () => ({ reminderSupport: jest.fn(), remindersOn: jest.fn(), turnRemindersOn: jest.fn() }));
jest.mock('@/components/tour/tour-context', () => ({ useTour: jest.fn() }));
jest.mock('@/hooks/use-membership', () => ({ useMembership: () => ({ session: { user: { id: 'ava', created_at: '2026-12-01T09:00:00Z' } } }) }));

const NOW = new Date('2026-12-05T12:00:00Z');
const store = new Map<string, string>();

beforeEach(() => {
  jest.clearAllMocks();
  store.clear();
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
  });
  (reminderSupport as jest.Mock).mockReturnValue('ready');
  (remindersOn as jest.Mock).mockResolvedValue(false);
  (turnRemindersOn as jest.Mock).mockResolvedValue('on');
  // Ava has had the tour's offer.
  (useTour as jest.Mock).mockReturnValue({ running: false, saved: { seen: [], offerDone: true } });
});

afterAll(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

const show = (props: Partial<Parameters<typeof ReminderOffer>[0]> = {}) =>
  render(
    <LookProvider>
      <ReminderOffer userId="ava" now={NOW} {...props} />
    </LookProvider>,
  );

// Today's one-time offer of reminders (the reminders A, 5 Dec).
describe("Today's offer of reminders", () => {
  it('asks once where they can work and are off; Turn on turns them on and it goes for good', async () => {
    await show();
    expect(await screen.findByTestId('reminder-offer')).toHaveTextContent(words('house.reminders.offerTitle'), { exact: false });
    await fireEvent.press(screen.getByTestId('reminder-offer-yes'));
    expect(turnRemindersOn).toHaveBeenCalledWith('ava');
    await waitFor(() => expect(screen.queryByTestId('reminder-offer')).toBeNull());
    expect(store.get('jonz.reminderOffer')).toBe('1');
  });

  it('puts it away for good on Not now', async () => {
    await show();
    await fireEvent.press(await screen.findByTestId('reminder-offer-no'));
    expect(screen.queryByTestId('reminder-offer')).toBeNull();
    expect(turnRemindersOn).not.toHaveBeenCalled();
    await screen.unmount();
    await show();
    await waitFor(() => expect(remindersOn).toHaveBeenCalled());
    expect(screen.queryByTestId('reminder-offer')).toBeNull();
  });

  it("never sits beside the tour's offer, nor during a tour", async () => {
    (useTour as jest.Mock).mockReturnValue({ running: false, saved: { seen: [], offerDone: false } });
    await show();
    await waitFor(() => expect(remindersOn).toHaveBeenCalled());
    expect(screen.queryByTestId('reminder-offer')).toBeNull();
    (useTour as jest.Mock).mockReturnValue({ running: true, saved: { seen: [], offerDone: true } });
    await screen.rerender(
      <LookProvider>
        <ReminderOffer userId="ava" now={NOW} />
      </LookProvider>,
    );
    expect(screen.queryByTestId('reminder-offer')).toBeNull();
  });

  it("isn't there when they're on already, can't work here, or are a step of a new house's setup", async () => {
    (remindersOn as jest.Mock).mockResolvedValue(true);
    await show();
    await waitFor(() => expect(remindersOn).toHaveBeenCalled());
    expect(screen.queryByTestId('reminder-offer')).toBeNull();
    await screen.unmount();
    (remindersOn as jest.Mock).mockResolvedValue(false);
    (reminderSupport as jest.Mock).mockReturnValue('unsupported');
    await show();
    expect(screen.queryByTestId('reminder-offer')).toBeNull();
    await screen.unmount();
    (reminderSupport as jest.Mock).mockReturnValue('ready');
    await show({ setup: true });
    await waitFor(() => expect(remindersOn).toHaveBeenCalled());
    expect(screen.queryByTestId('reminder-offer')).toBeNull();
  });
});
