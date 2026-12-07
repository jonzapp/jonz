import { buildStake, pocketView, wordsFor } from '@app/core';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { Text, useWindowDimensions } from 'react-native';

import { loadHouse } from '@/api/board';
import { catchUp } from '@/api/house';
import { addKid } from '@/api/kids';
import { loadPocket, payPocketMoney } from '@/api/pocket';
import { loadJohnList } from '@/api/settings';
import { loadStake } from '@/api/stake';
import { loadRecord } from '@/api/record';
import HouseScreen from '@/app/(house)/house';
import PocketScreen from '@/app/(house)/house/pocket';
import { snapshot, KINDS } from '@/testing/house';
import { renderPages, untilRead } from '@/testing/pages';
import { hoursFromNow as at, NOW } from '@/testing/clock';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn() }));
jest.mock('@/api/kids', () => ({ addKid: jest.fn() }));
jest.mock('@/api/stake', () => ({ loadStake: jest.fn(), confirmPayment: jest.fn() }));
jest.mock('@/api/record', () => ({ loadRecord: jest.fn() }));
jest.mock('@/api/pocket', () => ({ loadPocket: jest.fn(), payPocketMoney: jest.fn() }));
jest.mock('@/api/settings', () => ({ resetJoinCode: jest.fn(), loadJohnList: jest.fn() }));
jest.mock('@/api/supabase', () => ({ supabase: {} }));
// History and The house have their own tests.
const standIn = (name: string) => {
  const { Text: RNText } = jest.requireActual<typeof import('react-native')>('react-native');
  function StandIn() {
    return <RNText testID="lower">{name}</RNText>;
  }
  return StandIn;
};
jest.mock('@/components/house-page/history-section', () => ({ HistorySection: standIn('History') }));
jest.mock('@/components/house-page/setup-section', () => ({ SetupSection: standIn('How the family runs') }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));

let mockMe = 'priya';
jest.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ session: { user: { id: mockMe } }, house: { id: 'h1', name: 'The Parks' }, refresh: jest.fn() }),
}));

/** A family: Priya the parent, Sam and Maya the kids. Sam earned £5 in September, unpaid. */
function family() {
  const base = snapshot();
  return snapshot({
    house: { ...base.house, name: 'The Parks', kind: 'family', pocketCapMinor: 1000 },
    rules: { ...base.rules, stakeMinor: 0, lateForfeitMinor: 0, missedForfeitMinor: 0, disputeHours: 0 },
    members: [
      ...base.members,
      { userId: 'maya', name: 'Maya', photo: null, role: 'member', streak: 0, immunityTokenCount: 0, swapTokenCount: 0, prefs: { days: [], bestTime: null, rather: {} } },
    ],
  });
}

const POCKET = pocketView({
  earnings: [
    { user_id: 'sam', month: '2026-09', amount_minor: 500 },
    { user_id: 'sam', month: '2026-10', amount_minor: 270 },
    { user_id: 'maya', month: '2026-10', amount_minor: 450 },
  ],
  pays: [],
  kids: ['sam', 'maya'],
  month: '2026-10',
});

async function open(path = '/house') {
  await renderPages(
    {
      'house/index': HouseScreen,
      'house/pocket': PocketScreen,
      'house/stake': () => <Text>Stake page</Text>,
      'house/people/[userId]': () => <Text>Person page</Text>,
    },
    path,
  );
  await untilRead(words);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockMe = 'priya';
  (useWindowDimensions as jest.Mock).mockReturnValue({ width: 360, height: 780, scale: 2, fontScale: 1 });
  (loadHouse as jest.Mock).mockResolvedValue(family());
  (catchUp as jest.Mock).mockResolvedValue(false);
  // Last week: a John each, the parent's too, all done on time.
  const week = { id: 'w0', starts_on: at(-216).slice(0, 10), starts_at: at(-216), ends_at: at(-48) };
  const john = (userId: string) => ({
    id: userId, week_id: 'w0', user_id: userId, name: 'Bins', points: 2, due_at: at(-150), done_at: null, outcome: 'done', excused: false, covered_by: null,
  });
  (loadRecord as jest.Mock).mockResolvedValue({ weeks: [week], shares: [], johns: ['priya', 'sam', 'maya'].map(john), crew: [], away: [] });
  (loadStake as jest.Mock).mockResolvedValue({
    ...buildStake({ ledger: [], closedMonths: [], memberIds: ['priya', 'sam', 'maya'], stakeMinor: 0, month: '2026-10' }),
    ledger: [],
    closedMonths: [],
  });
  (loadJohnList as jest.Mock).mockResolvedValue({ kinds: KINDS, johns: [], groups: [] });
  (loadPocket as jest.Mock).mockResolvedValue(POCKET);
  (payPocketMoney as jest.Mock).mockResolvedValue(500);
});

describe("a family's House", () => {
  it('shows the month so far and Pay day in place of the Stake', async () => {
    await open();
    const card = within(await screen.findByTestId('pocket'));
    expect(card.getByTestId('pocket-so-far')).toHaveTextContent('£7.20 earned so far');
    expect(card.getByText(/Pay day is 1 /)).toBeOnTheScreen();
    expect(screen.getByTestId('family-line')).toHaveTextContent('1 parent, 2 kids, up to £10 a month each');
    expect(screen.queryByTestId('house-figures')).toBeNull();
  });

  it("lets a parent say they've paid a kid for a month that's over", async () => {
    await open();
    expect(await screen.findByText('Pay Sam £5 for September')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Paid Sam £5' }));
    await waitFor(() => expect(payPocketMoney).toHaveBeenCalledWith('h1', 'sam', '2026-09'));
  });

  it('gives a kid owed for two months one row, and one Paid pays both', async () => {
    (loadPocket as jest.Mock).mockResolvedValue(
      pocketView({
        earnings: [
          { user_id: 'sam', month: '2026-08', amount_minor: 120 },
          { user_id: 'sam', month: '2026-09', amount_minor: 500 },
          { user_id: 'sam', month: '2026-10', amount_minor: 270 },
        ],
        pays: [],
        kids: ['sam', 'maya'],
        month: '2026-10',
      }),
    );
    await open();
    expect(await screen.findByText('Pay Sam £6.20 for August and September')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Paid Sam £6.20' }));
    await waitFor(() => expect(payPocketMoney).toHaveBeenCalledTimes(2));
    expect(payPocketMoney).toHaveBeenNthCalledWith(1, 'h1', 'sam', '2026-08');
    expect(payPocketMoney).toHaveBeenNthCalledWith(2, 'h1', 'sam', '2026-09');
  });

  it("shows a kid only their own, with no button", async () => {
    mockMe = 'maya';
    await open();
    await screen.findByTestId('pocket');
    expect(screen.queryByText('Pay Sam £5 for September')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Paid Sam £5' })).toBeNull();
  });

  it("leads a kid's card with their own money, not the family's", async () => {
    mockMe = 'maya';
    await open();
    const card = within(await screen.findByTestId('pocket'));
    expect(card.getByTestId('pocket-so-far')).toHaveTextContent('£4.50 earned so far');
  });

  it('lists only the kids on the Table, with what each has earned this month', async () => {
    await open();
    const table = within(await screen.findByTestId('house-table'));
    await waitFor(() => expect(table.getByText('£2.70')).toBeOnTheScreen());
    expect(table.getAllByTestId('record-row').map((row) => row.props.accessibilityLabel)).toEqual([
      'Sam, 100% on time, 1 on time, £2.70',
      'Maya, 100% on time, 1 on time, £4.50',
    ]);
    expect(table.getByText(`${words('week.record.intro')} ${words('house.table.key.pocket')}`)).toBeOnTheScreen();
    expect(table.getByText(words('house.pocket.howItWorks'))).toBeOnTheScreen();
  });
});

describe('adding a child', () => {
  it("is a parent's, from the Table: a name and the year they were born", async () => {
    (addKid as jest.Mock).mockResolvedValue('kit');
    await open();
    await fireEvent.press(await screen.findByTestId('add-a-child'));
    const form = within(screen.getByTestId('add-kid-form'));
    await fireEvent.changeText(form.getByTestId('kid-name'), 'Kit Park');
    await fireEvent.changeText(form.getByTestId('kid-born'), '20');
    await fireEvent.press(form.getByTestId('add-kid'));
    expect(form.getByText(words('people.kids.problems.born'))).toBeOnTheScreen();
    expect(addKid).not.toHaveBeenCalled();
    await fireEvent.changeText(form.getByTestId('kid-born'), String(new Date(NOW).getFullYear() - 7));
    await fireEvent.press(form.getByTestId('add-kid'));
    await waitFor(() => expect(addKid).toHaveBeenCalledWith(expect.any(String), 'Kit Park', new Date(NOW).getFullYear() - 7));
  });

  it("isn't offered to a kid", async () => {
    mockMe = 'maya';
    await open();
    await screen.findByTestId('house-table');
    expect(screen.queryByTestId('add-a-child')).toBeNull();
  });

  it("gives a kid the same one page: no invite, no Pass, how the family runs under History", async () => {
    mockMe = 'maya';
    await open();
    await screen.findByTestId('house-table');
    expect(screen.queryByTestId('house-shows')).toBeNull();
    expect(screen.queryByTestId('invite')).toBeNull();
    expect(screen.queryByTestId('pass-section')).toBeNull();
    expect(screen.getAllByTestId('lower').map((node) => node.props.children)).toEqual(['History', 'How the family runs']);
  });

  it('gives a parent the same one page, with the invite on Standings', async () => {
    await open();
    await screen.findByTestId('house-table');
    expect(screen.queryByTestId('house-shows')).toBeNull();
    expect(screen.getByTestId('invite')).toBeOnTheScreen();
    expect(screen.getAllByTestId('lower').map((node) => node.props.children)).toEqual(['History', 'How the family runs']);
  });
});

describe('Pocket money history', () => {
  it('lists each month, newest first, with what is still to pay', async () => {
    await open('/house/pocket');
    const months = await screen.findAllByTestId('pocket-month');
    expect(months).toHaveLength(2);
    expect(within(months[1]).getByText('£5 still to pay')).toBeOnTheScreen();
  });
});
