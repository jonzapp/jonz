import { buildStake, dayName, type HistoryRow, wordsFor } from '@app/core';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';

import { loadHouse } from '@/api/board';
import { catchUp } from '@/api/house';
import { loadStake, type StakeRead } from '@/api/stake';
import StakeScreen from '@/app/(house)/house/stake';
import { snapshot } from '@/testing/house';
import { renderPages, untilRead } from '@/testing/pages';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn() }));
jest.mock('@/api/stake', () => ({ loadStake: jest.fn(), confirmPayment: jest.fn() }));
jest.mock('@/api/resets', () => ({ previewReset: jest.fn(), applyReset: jest.fn() }));
jest.mock('@/api/supabase', () => ({ supabase: {} }));
jest.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ session: { user: { id: 'priya' } }, house: { id: 'h1', name: 'Flat 3' } }),
}));

function entry(
  id: number,
  userId: string,
  kind: string,
  amountMinor: number,
  month: string,
  rest: Partial<HistoryRow> = {},
): HistoryRow {
  return {
    id,
    user_id: userId,
    kind,
    amount_minor: amountMinor,
    month,
    counterparty_user_id: null,
    created_at: '2026-10-01T09:00:00Z',
    john: null,
    ...rest,
  };
}

/** The Stake as the page reads it: whatever buildStake makes of the ledger, and the ledger itself. */
function stakeRead(ledger: HistoryRow[], closedMonths: string[] = []): StakeRead {
  const built = buildStake({ ledger, closedMonths, memberIds: ['priya', 'sam'], stakeMinor: 2000, month: '2026-10' });
  return { ...built, ledger, closedMonths };
}

/** September closed and was shared out; this month Sam has been late and missed one. */
const LEDGER = [
  entry(5, 'sam', 'forfeit', -100, '2026-10', {
    created_at: '2026-10-21T08:00:00Z',
    john: { name: 'Bins out', outcome: 'late', due_at: '2026-10-20T19:00:00Z' },
  }),
  entry(4, 'priya', 'forfeit', -300, '2026-10', {
    created_at: '2026-10-19T08:00:00Z',
    john: { name: 'Wipe the hob', outcome: 'missed', due_at: '2026-10-18T19:00:00Z' },
  }),
  entry(3, 'sam', 'payment', 400, '2026-10', { counterparty_user_id: 'priya', created_at: '2026-10-12T10:00:00Z' }),
  entry(2, 'priya', 'payment', -400, '2026-10', { counterparty_user_id: 'sam', created_at: '2026-10-12T10:00:00Z' }),
  entry(1, 'priya', 'share', 400, '2026-09'),
];

async function open() {
  await renderPages({ 'house/stake': StakeScreen, 'house/index': () => null }, '/house/stake');
  await untilRead(words);
  await waitFor(() => expect(screen.queryByLabelText(words('house.page.readingStake'))).toBeNull());
}

beforeEach(() => {
  jest.clearAllMocks();
  (loadHouse as jest.Mock).mockResolvedValue(snapshot());
  (catchUp as jest.Mock).mockResolvedValue(false);
  (loadStake as jest.Mock).mockResolvedValue(stakeRead(LEDGER, ['2026-09']));
});

it('names the page in the bar, with the way back to House, and the stake first on the page', async () => {
  await open();
  const bar = within(screen.getByTestId('title-bar'));
  expect(bar.getByRole('header', { name: words('house.stake.title') })).toBeOnTheScreen();
  expect(within(screen.getByTestId('top-line')).getByText(words('house.stake.sub', { stake: '£20' }))).toBeOnTheScreen();
  expect(bar.getByRole('button', { name: words('common.shell.backTo', { place: words('common.section.house') }) })).toBeOnTheScreen();
});

/** Pages the calendar back from this month (November, the pretend now's) to October. */
async function toOctober() {
  await fireEvent.press(screen.getByRole('button', { name: words('house.away.earlierMonth') }));
  expect(screen.getByTestId('money-shown')).toHaveTextContent('October 2026');
}

it('opens on this month, as Who\'s away does, and says when nothing was late or missed in it', async () => {
  await open();
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.getByTestId('money-shown')).toHaveTextContent('November 2026');
  expect(screen.getByTestId('money-today')).toBeOnTheScreen();
  // Said once, beside the calendar; the key still says what a dot is.
  expect(within(screen.getByTestId('money-people')).getByTestId('money-clean')).toBeOnTheScreen();
  expect(screen.getAllByText(words('house.stake.cleanMonth'))).toHaveLength(1);
  expect(within(screen.getByTestId('money-key')).getByText(words('house.stake.keyIntro'))).toBeOnTheScreen();
  // Nothing after this month, and nothing before the first month with money in it.
  expect(screen.getByRole('button', { name: words('house.away.laterMonth') })).toBeDisabled();
  await toOctober();
  await fireEvent.press(screen.getByRole('button', { name: words('house.away.earlierMonth') }));
  expect(screen.getByTestId('money-shown')).toHaveTextContent('September 2026');
  expect(screen.getByRole('button', { name: words('house.away.earlierMonth') })).toBeDisabled();
});

it('marks each late or missed John on its day, and the day opens on whose it was', async () => {
  await open();
  await toOctober();
  const sunday = screen.getByRole('button', { name: words('house.stake.dayLabel', { day: dayName('2026-10-18', words), count: 1 }) });
  expect(screen.getByRole('button', { name: words('house.stake.dayLabel', { day: dayName('2026-10-20', words), count: 1 }) })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: words('house.stake.dayLabel', { day: dayName('2026-10-19', words), count: 0 }) })).toBeOnTheScreen();
  expect(within(screen.getByTestId('money-key')).getByText(words('house.stake.keyIntro'))).toBeOnTheScreen();
  await fireEvent.press(sunday);
  const sheet = within(screen.getByTestId('money-day-sheet'));
  expect(sheet.getByTestId('money-day-entry')).toHaveTextContent(`Wipe the hobYou, ${words('house.stake.missed').toLowerCase()}−£3`);
  // The day after walks on, as Who's away's day sheet does: Monday had nothing.
  await fireEvent.press(sheet.getByRole('button', { name: words('house.away.dayAfter') }));
  expect(within(screen.getByTestId('money-day-sheet')).getByText(words('house.stake.cleanDay'))).toBeOnTheScreen();
});

it('says the month in words beside it: who lost what, then a payment once', async () => {
  await open();
  await toOctober();
  const people = screen.getAllByTestId('money-person');
  // Most lost first.
  expect(people[0]).toHaveTextContent(new RegExp(`You${words('house.page.missedCount', { n: 1 })}−£3$`));
  expect(people[1]).toHaveTextContent(new RegExp(`Sam${words('house.page.lateCount', { n: 1 })}−£1$`));
  const entries = screen.getAllByTestId('ledger-entry');
  // A payment you're in, from your side, its amount unsigned: the ledger's sign would read being paid as a loss.
  expect(entries[0]).toHaveTextContent(new RegExp(`${words('house.stake.paid', { from: 'Sam', to: words('house.stake.yourself') })}${words('house.stake.received', { day: 'Mon 12 Oct' })}£4$`));
  // The payment's other side isn't a second entry.
  expect(entries).toHaveLength(1);
  // September's own share is still yours.
  await fireEvent.press(screen.getByRole('button', { name: words('house.away.earlierMonth') }));
  expect(screen.getByTestId('ledger-entry')).toHaveTextContent(new RegExp(`${words('house.stake.share')}You, Thu 1 Oct\\+£4`));
});

it("puts a month's shares on one line, yours first", async () => {
  (loadStake as jest.Mock).mockResolvedValue(stakeRead([entry(2, 'sam', 'share', 250, '2026-09'), entry(1, 'priya', 'share', 400, '2026-09')], ['2026-09']));
  await open();
  await fireEvent.press(screen.getByRole('button', { name: words('house.away.earlierMonth') }));
  await fireEvent.press(screen.getByRole('button', { name: words('house.away.earlierMonth') }));
  const shares = screen.getByTestId('ledger-entry');
  expect(shares).toHaveTextContent(`${words('house.stake.sharedOut')}You +£4, Sam +£2.50`);
});

it("keeps the amount of a payment between two others to them", async () => {
  (loadStake as jest.Mock).mockResolvedValue(
    stakeRead([
      entry(2, 'sam', 'payment', 250, '2026-10', { counterparty_user_id: 'ben', created_at: '2026-10-12T10:00:00Z' }),
      entry(1, 'ben', 'payment', -250, '2026-10', { counterparty_user_id: 'sam', created_at: '2026-10-12T10:00:00Z' }),
    ]),
  );
  await open();
  await toOctober();
  const payment = screen.getByTestId('ledger-entry');
  expect(payment).toHaveTextContent(new RegExp(`^${words('house.stake.paid', { from: 'Sam', to: words('house.page.formerHousemate') })}`));
  expect(payment).not.toHaveTextContent(/£/);
});

it('says when the ledger is empty', async () => {
  (loadStake as jest.Mock).mockResolvedValue(stakeRead([]));
  await open();
  expect(screen.getByText(words('house.stake.empty'))).toBeOnTheScreen();
  expect(screen.getByText(words('house.stake.emptyBody'))).toBeOnTheScreen();
});

it("says when it can't read the Stake, and tries again", async () => {
  (loadStake as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  await renderPages({ 'house/stake': StakeScreen }, '/house/stake');
  expect(await screen.findByRole('alert')).toHaveTextContent(words('house.page.stakeUnreadable'));
  await fireEvent.press(screen.getByRole('button', { name: words('common.shell.retry') }));
  expect(await screen.findByTestId('money-calendar')).toBeOnTheScreen();
});

it("gives an admin Let everyone off as the last row of that month's words", async () => {
  await open();
  await toOctober();
  expect(within(screen.getByTestId('money-people')).getByTestId('let-off-2026-10')).toBeOnTheScreen();
  // September had no forfeits, so nothing to let off.
  await fireEvent.press(screen.getByRole('button', { name: words('house.away.earlierMonth') }));
  expect(screen.queryByTestId('let-off-2026-09')).toBeNull();
});
