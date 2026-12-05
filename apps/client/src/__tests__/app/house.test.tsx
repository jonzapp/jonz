import { BIN_NIGHT, buildStake, type HistoryRow, monthOf, monthWord, stakeRules, lateMissedLine, wordsFor } from '@app/core';
import { router, Slot } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { Linking, Platform, Share, Text, useWindowDimensions } from 'react-native';

import { loadAway } from '@/api/away';
import { loadHouse } from '@/api/board';
import { catchUp } from '@/api/house';
import { loadJohnList, resetJoinCode } from '@/api/settings';
import { confirmPayment, loadStake, type StakeRead } from '@/api/stake';
import * as Clipboard from 'expo-clipboard';
import { loadTable } from '@/api/table';
import HouseScreen from '@/app/(house)/house';
import { HouseWorkspace } from '@/components/house/workspace';
import { assignment, snapshot, KINDS } from '@/testing/house';
import { renderPages, untilRead } from '@/testing/pages';
import { NOW } from '@/testing/clock';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/away', () => ({ loadAway: jest.fn() }));
jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn() }));
jest.mock('@/api/kids', () => ({ addKid: jest.fn() }));
jest.mock('@/api/stake', () => ({ loadStake: jest.fn(), confirmPayment: jest.fn() }));
jest.mock('@/api/table', () => ({ loadTable: jest.fn() }));
jest.mock('@/api/settings', () => ({ resetJoinCode: jest.fn(), loadJohnList: jest.fn() }));
jest.mock('@/api/supabase', () => ({ supabase: {} }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));

// History and The house have their own tests: here they only have to be
// mounted, in their order, beside and under Standings.
const standIn = (name: string) => {
  const { Text: RNText } = jest.requireActual<typeof import('react-native')>('react-native');
  function StandIn() {
    return <RNText testID="lower">{name}</RNText>;
  }
  return StandIn;
};
jest.mock('@/components/house-page/history-section', () => ({ HistorySection: standIn('History') }));
jest.mock('@/components/house-page/setup-section', () => ({ SetupSection: standIn('The house') }));

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ session: { user: { id: 'priya' } }, house: { id: 'h1', name: 'Flat 3' }, refresh: jest.fn() }),
}));

const entry = (id: number, userId: string, kind: string, amountMinor: number, month: string): HistoryRow => ({
  id,
  user_id: userId,
  kind,
  amount_minor: amountMinor,
  month,
  counterparty_user_id: null,
  created_at: '2026-10-10T12:00:00Z',
  john: null,
});

/** The Stake as House reads it: what buildStake makes of the ledger, and the ledger itself. */
function stakeRead(ledger: HistoryRow[], closedMonths: string[] = []): StakeRead {
  const built = buildStake({ ledger, closedMonths, memberIds: ['priya', 'sam'], stakeMinor: 2000, month: '2026-10' });
  return { ...built, ledger, closedMonths };
}

/** September closed with Sam £4 down, so Sam owes you £4; this month Sam is £3 down too. */
const OWED_TO_YOU = stakeRead(
  [
    entry(3, 'sam', 'forfeit', -300, '2026-10'),
    entry(2, 'sam', 'forfeit', -400, '2026-09'),
    entry(1, 'priya', 'share', 400, '2026-09'),
  ],
  ['2026-09'],
);

/** Shows the Table's week or month, from the menu in its header. */
async function showSpan(name: string) {
  await fireEvent.press(screen.getByTestId('table-span'));
  await fireEvent.press(screen.getByRole('radio', { name }));
}

/** House, with the pages it pushes standing in as their names. */
async function open({ workspace = false } = {}) {
  await renderPages(
    {
      // House's workspace, as its stack's layout puts it round each page.
      ...(workspace
        ? {
            'house/_layout': () => (
              <HouseWorkspace>
                <Slot />
              </HouseWorkspace>
            ),
          }
        : {}),
      'house/index': HouseScreen,
      'house/stake': () => <Text>Stake page</Text>,
      'house/wall': () => <Text>Wall page</Text>,
      'house/people/[userId]': () => <Text>Person page</Text>,
      'house/you': () => <Text>You page</Text>,
    },
    '/house',
  );
  await untilRead(words);
  // The Stake, the Table and time away are read after the house itself.
  // Standings' money fills in once the Stake is read, or the Stake says it couldn't be.
  await waitFor(() =>
    expect(
      screen.queryByText(words('house.page.stakeUnreadable')) ?? within(screen.getByTestId('house-table')).getAllByText(/£/)[0],
    ).toBeOnTheScreen(),
  );
  await waitFor(() => expect(screen.queryByLabelText(words('house.page.readingTable'))).toBeNull());
}

beforeEach(() => {
  jest.clearAllMocks();
  // The narrowest phone unless a test says otherwise.
  (useWindowDimensions as jest.Mock).mockReturnValue({ width: 360, height: 780, scale: 2, fontScale: 1 });
  const members = snapshot().members.map((m) => (m.userId === 'sam' ? { ...m, streak: 5, swapTokens: 1 } : m));
  (loadHouse as jest.Mock).mockResolvedValue(
    snapshot({
      members,
      assignments: [
        assignment({ id: 'a1', done_at: new Date(NOW.getTime() - 3_600_000).toISOString(), points: 3 }),
        assignment({ id: 'a2', user_id: 'sam', points: 5 }),
      ],
    }),
  );
  (catchUp as jest.Mock).mockResolvedValue(false);
  (loadTable as jest.Mock).mockResolvedValue({
    month: '2026-10',
    monthTable: [
      { userId: 'sam', points: 12, done: 4, late: 1, missed: 0, rank: 1 },
      { userId: 'priya', points: 9, done: 3, late: 0, missed: 0, rank: 2 },
    ],
    balances: [
      { userId: 'priya', balance: -3, weeksToEven: 2 },
      { userId: 'sam', balance: 3, weeksToEven: 0 },
    ],
  });
  (loadStake as jest.Mock).mockResolvedValue(OWED_TO_YOU);
  (loadAway as jest.Mock).mockResolvedValue({ today: '2026-10-26', periods: [] });
  (loadJohnList as jest.Mock).mockResolvedValue({
    kinds: KINDS,
    johns: [
      { points: 3, everyWeeks: 1 },
      { points: 2, everyWeeks: 2 },
    ],
    groups: [],
  });
  (confirmPayment as jest.Mock).mockResolvedValue(undefined);
});

// Undoes the web's Platform.OS and Share's stand-in.
afterEach(() => jest.restoreAllMocks());

it('names the tab in the title bar and the house under it, then runs settling up, Standings, History and The house down one page', async () => {
  await open();
  const bar = within(screen.getByTestId('title-bar'));
  // The bar says House, like the tab, so a long name never crowds Help and the sparkles; the house's own name heads the page.
  expect(bar.getByRole('header', { name: words('common.title.house') })).toBeOnTheScreen();
  expect(bar.queryByText('Flat 3')).toBeNull();
  expect(within(screen.getByTestId('page-name')).getByRole('header', { name: 'Flat 3' })).toBeOnTheScreen();
  // House is a tab's top: there's no way back from it.
  expect(bar.queryByRole('button', { name: words('common.shell.back') })).toBeNull();
  expect(screen.getByTestId('settle-up')).toBeOnTheScreen();
  expect(within(screen.getByTestId('house-table')).getByRole('header', { name: words('house.page.table') })).toBeOnTheScreen();
  expect(screen.getAllByTestId('lower').map((node) => node.props.children)).toEqual(['History', 'The house']);
  // Nothing behind a switch, no figures over the top, and the Pass's chart is on its own page.
  expect(screen.queryByTestId('house-shows')).toBeNull();
  expect(screen.queryByTestId('house-figures')).toBeNull();
  expect(screen.queryByTestId('pass-section')).toBeNull();
  // This house has the Pass, so Standings and settling up show, not the lock.
  expect(screen.queryByTestId('table-locked')).toBeNull();
});

it('gives way to a row to the Pass page where Standings would be, without the Pass', async () => {
  const lapsed = snapshot();
  (loadHouse as jest.Mock).mockResolvedValue(snapshot({ house: { ...lapsed.house, pass: { ...lapsed.house.pass, plan: 'trial', until: new Date('2026-01-01T00:00:00Z') } } }));
  await renderPages({ 'house/index': HouseScreen, 'house/pass': () => <Text>Pass page</Text> }, '/house');
  await untilRead(words);
  expect(screen.getByTestId('table-locked')).toBeOnTheScreen();
  expect(screen.queryByTestId('house-table')).toBeNull();
  expect(screen.queryByTestId('settle-up')).toBeNull();
  expect(screen.getAllByTestId('lower').map((node) => node.props.children)).toEqual(['History', 'The house']);
});

describe('your month and settling up', () => {
  it('has nothing to settle when nobody owes anything', async () => {
    (loadStake as jest.Mock).mockResolvedValue(stakeRead([]));
    await open();
    expect(screen.queryByTestId('settle-up')).toBeNull();
  });

  it('marks what is owed to you received, from the month it is from', async () => {
    await open();
    const transfer = screen.getByTestId('transfer');
    expect(transfer).toHaveTextContent(
      new RegExp(`${words('house.page.owesYouFor', { name: 'Sam', amount: '£4', months: 'September' })}${words('house.page.paidHowYouLike')}`),
    );
    // It shows the amount beside the row, and names who paid to a screen reader.
    expect(within(transfer).getByText(words('house.page.markReceived', { amount: '£4' }))).toBeOnTheScreen();
    await fireEvent.press(within(transfer).getByRole('button', { name: words('house.page.markReceivedFrom', { name: 'Sam', amount: '£4' }) }));
    expect(confirmPayment).toHaveBeenCalledWith('h1', 'sam', 400);
  });

  it('in a Splitwise house, copies the description and amount across and marks it added there', async () => {
    const base = await (loadHouse as jest.Mock)();
    (loadHouse as jest.Mock).mockResolvedValue({ ...base, house: { ...base.house, settleIn: 'splitwise' } });
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await open();
    const transfer = screen.getByTestId('transfer');
    expect(transfer).toHaveTextContent(new RegExp(words('house.page.splitwiseHow', { name: 'Sam' })));
    // The description and the amount each copy on their own; the box shows £4, the copy is the bare 4.
    const description = words('house.page.splitwiseDescriptionFor', { months: 'September' });
    expect(within(transfer).getByText(description)).toBeOnTheScreen();
    expect(within(transfer).getByText('£4')).toBeOnTheScreen();
    // Each box says which of Splitwise's boxes it goes in.
    expect(within(transfer).getByText(words('house.page.splitwiseDescriptionLabel'))).toBeOnTheScreen();
    expect(within(transfer).getByText(words('house.page.splitwiseAmountLabel'))).toBeOnTheScreen();
    await fireEvent.press(within(transfer).getByRole('button', { name: words('common.copy.spoken', { plain: description }) }));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(description);
    await fireEvent.press(within(transfer).getByRole('button', { name: words('house.page.copyAmountFrom', { name: 'Sam', amount: '£4' }) }));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('4');
    await fireEvent.press(screen.getByRole('button', { name: words('house.page.openSplitwise') }));
    expect(openURL).toHaveBeenCalledWith('https://secure.splitwise.com/');
    expect(within(transfer).queryByText(words('house.page.markReceived', { amount: '£4' }))).toBeNull();
    await fireEvent.press(within(transfer).getByRole('button', { name: words('house.page.addedToSplitwiseFrom', { name: 'Sam', amount: '£4' }) }));
    expect(confirmPayment).toHaveBeenCalledWith('h1', 'sam', 400, 'splitwise');
    openURL.mockRestore();
  });

  it('says why marking it received was refused', async () => {
    (confirmPayment as jest.Mock).mockRejectedValue(new Error('Only the one who was paid can mark it received.'));
    await open();
    await fireEvent.press(screen.getByRole('button', { name: words('house.page.markReceivedFrom', { name: 'Sam', amount: '£4' }) }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Only the one who was paid can mark it received.');
  });

  it('what you owe waits on them, with nothing to press', async () => {
    (loadStake as jest.Mock).mockResolvedValue(
      stakeRead([entry(2, 'priya', 'forfeit', -400, '2026-09'), entry(1, 'sam', 'share', 400, '2026-09')], ['2026-09']),
    );
    await open();
    const transfer = screen.getByTestId('transfer');
    expect(transfer).toHaveTextContent(
      new RegExp(`${words('house.page.youOweFor', { name: 'Sam', amount: '£4', months: 'September' })}${words('house.page.waitingFor', { name: 'Sam' })}`),
    );
    expect(within(transfer).queryByRole('button')).toBeNull();
  });

  it('offers no button for what someone who has left owes, and makes the next one amber', async () => {
    (loadStake as jest.Mock).mockResolvedValue(
      stakeRead(
        [
          entry(3, 'ben', 'forfeit', -200, '2026-09'),
          entry(2, 'sam', 'forfeit', -400, '2026-09'),
          entry(1, 'priya', 'share', 600, '2026-09'),
        ],
        ['2026-09'],
      ),
    );
    await open();
    const transfers = screen.getAllByTestId('transfer');
    const gone = transfers.find((t) => within(t).queryByText(words('house.page.gone')))!;
    expect(gone).toHaveTextContent(new RegExp(words('house.page.owesYou', { name: words('common.shell.formerHousemate'), amount: '£2' })));
    expect(within(gone).queryByRole('button')).toBeNull();
    // The one amber button is Sam's, the only one the database would take.
    expect(screen.getAllByRole('button', { name: /^Mark/ })).toHaveLength(1);
    expect(screen.getByRole('button', { name: words('house.page.markReceivedFrom', { name: 'Sam', amount: '£4' }) })).toHaveStyle({
      backgroundColor: BIN_NIGHT.light.hivis,
    });
  });

  it("says when it can't read the Stake, and tries again", async () => {
    (loadStake as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    await open();
    expect(await screen.findByRole('alert')).toHaveTextContent(words('house.page.stakeUnreadable'));
    await fireEvent.press(screen.getByRole('button', { name: words('common.shell.retry') }));
    await waitFor(() => expect(screen.getByTestId('settle-up')).toBeOnTheScreen());
  });
});

describe('the Table', () => {
  it('ranks the week, you first with what you hold and the month money', async () => {
    await open();
    const standings = screen.getAllByTestId('standing');
    expect(standings).toHaveLength(2);
    expect(standings[0]).toHaveTextContent(new RegExp(`${words('house.page.you')}3 pts, ${words('house.page.streak', { weeks: 3 })}\\+£3`));
    // Sam's late John in the month comes before his streak, and leaves no room for it.
    expect(standings[1]).toHaveTextContent(new RegExp(`Sam0 pts,${lateMissedLine(1, 0, words)} in Oct−£3`));
    expect(within(standings[1]).getByText(lateMissedLine(1, 0, words))).toHaveStyle({ color: BIN_NIGHT.light.hazard });
  });

  it('sets your own late and missed and money lost in hazard, as everyone else\'s: your row is never filled', async () => {
    (loadStake as jest.Mock).mockResolvedValue(stakeRead([entry(1, 'priya', 'forfeit', -100, '2026-10')]));
    (loadTable as jest.Mock).mockResolvedValue({
      month: '2026-10',
      monthTable: [
        { userId: 'priya', points: 9, done: 3, late: 1, missed: 0, rank: 1 },
        { userId: 'sam', points: 2, done: 1, late: 0, missed: 0, rank: 2 },
      ],
      balances: [],
    });
    await open();
    const you = screen.getAllByTestId('standing')[0];
    expect(you).not.toHaveStyle({ backgroundColor: BIN_NIGHT.light.secondary });
    // On the card colour, as every row is, so the hazard words keep their colour.
    expect(within(you).getByText(lateMissedLine(1, 0, words))).toHaveStyle({ color: BIN_NIGHT.light.hazard });
    expect(within(you).getByText('−£1')).toHaveStyle({ color: BIN_NIGHT.light.hazard });
    expect(within(you).getByLabelText(words('house.page.losing', { amount: '−£1' }))).toBeOnTheScreen();
  });

  it('says more about each housemate where the row is wider', async () => {
    (useWindowDimensions as jest.Mock).mockReturnValue({ width: 1440, height: 900, scale: 1, fontScale: 1 });
    await open();
    expect(screen.getAllByTestId('standing')[1]).toHaveTextContent(
      new RegExp(`Sam0 pts,${lateMissedLine(1, 0, words)} in Oct, ${words('house.page.streak', { weeks: 5 })}−£3`),
    );
  });

  it('shows the month from the menu in its header, and back', async () => {
    await open();
    expect(screen.getByTestId('table-span')).toHaveTextContent(words('house.page.week'));
    await showSpan('October');
    expect(screen.getByTestId('table-span')).toHaveTextContent('October');
    const month = screen.getAllByTestId('standing');
    expect(month[0]).toHaveTextContent(new RegExp(`Sam12 pts,${lateMissedLine(1, 0, words)} in Oct−£3`));
    expect(month[1]).toHaveTextContent(new RegExp(`${words('house.page.you')}9 pts`));
    await showSpan(words('house.page.week'));
    expect(screen.getAllByTestId('standing')[0]).toHaveTextContent(/3 pts/);
  });

  it("opens a housemate's page", async () => {
    await open();
    await fireEvent.press(within(screen.getAllByTestId('standing')[1]).getByRole('link'));
    expect(screen).toHavePathname('/house/people/sam');
    expect(screen.getByText('Person page')).toBeOnTheScreen();
  });

  it("says when it can't read the month's Table", async () => {
    (loadTable as jest.Mock).mockRejectedValue(new Error('offline'));
    await open();
    // With no Table read, the menu offers this month on the house's clock, whenever the test runs.
    await showSpan(monthWord(monthOf(new Date(NOW), 'Europe/London'), words));
    expect(screen.getByRole('alert')).toHaveTextContent(words('house.page.tableUnreadable'));
  });

  it('shares the join code and the link to it', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    await open();
    await fireEvent.press(screen.getByTestId('invite'));
    expect(screen.getByTestId('invite-code')).toHaveTextContent('AB3DEF7H');
    expect(screen.getByTestId('invite-url')).toHaveTextContent(/\/join\/AB3DEF7H$/);
    await fireEvent.press(screen.getByTestId('share-invite'));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ title: words('door.invite.shareTitle', { house: 'Flat 3' }) }));
  });

  it('leaves copying to the share sheet on a phone, which has no clipboard of its own here', async () => {
    await open();
    await fireEvent.press(screen.getByTestId('invite'));
    expect(screen.getByTestId('share-invite')).toBeOnTheScreen();
    expect(screen.queryByTestId('copy-link')).toBeNull();
  });

  it('copies the link on the web', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    await open();
    await fireEvent.press(screen.getByTestId('invite'));
    await fireEvent.press(screen.getByTestId('copy-link'));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/join/AB3DEF7H'));
    expect(await screen.findByText(words('door.invite.copied'))).toBeOnTheScreen();
  });

  it('copies the link from Share invite in a browser with no share sheet', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const share = jest.spyOn(Share, 'share');
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText }, share: undefined });
    await open();
    await fireEvent.press(screen.getByTestId('invite'));
    await fireEvent.press(screen.getByTestId('share-invite'));
    expect(share).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/join/AB3DEF7H'));
    expect(await screen.findByText(words('door.invite.copied'))).toBeOnTheScreen();
  });

  it('gives an admin a new code, and reads the house again to show it', async () => {
    (resetJoinCode as jest.Mock).mockResolvedValue(undefined);
    await open();
    await fireEvent.press(screen.getByTestId('invite'));
    expect(screen.getByText(words('door.invite.newCodeNote'))).toBeOnTheScreen();
    const reads = (loadHouse as jest.Mock).mock.calls.length;
    (loadHouse as jest.Mock).mockResolvedValue(snapshot({ house: { ...snapshot().house, joinCode: 'ZX9KPQ2M' } }));
    await fireEvent.press(screen.getByTestId('new-code'));
    expect(resetJoinCode).toHaveBeenCalledWith('h1');
    await waitFor(() => expect(screen.getByTestId('invite-code')).toHaveTextContent('ZX9KPQ2M'));
    expect((loadHouse as jest.Mock).mock.calls.length).toBeGreaterThan(reads);
  });

  it("doesn't offer a housemate a new code", async () => {
    const members = snapshot().members.map((m) => ({ ...m, role: m.userId === 'priya' ? ('member' as const) : ('admin' as const) }));
    (loadHouse as jest.Mock).mockResolvedValue(snapshot({ members }));
    await open();
    await fireEvent.press(screen.getByTestId('invite'));
    expect(screen.getByTestId('share-invite')).toBeOnTheScreen();
    expect(screen.queryByTestId('new-code')).toBeNull();
  });

  it('says how points and the stake work, in the house’s own numbers', async () => {
    await open();
    await fireEvent.press(screen.getByTestId('how-it-works'));
    for (const rule of stakeRules(snapshot().rules, 100, words)) expect(screen.getByText(rule.body)).toBeOnTheScreen();
  });
});

it('reads the house again each time House comes into view', async () => {
  await renderPages(
    {
      '(tabs)/_layout': () => (
        <Tabs screenOptions={{ headerShown: false }}>
          <Tabs.Screen name="house" />
          <Tabs.Screen name="week" />
        </Tabs>
      ),
      '(tabs)/house': HouseScreen,
      '(tabs)/week': () => <Text>Week screen</Text>,
    },
    '/house',
  );
  await untilRead(words);
  expect(screen.getByRole('header', { name: 'Flat 3' })).toBeOnTheScreen();
  // Someone else renames the house while you're on another tab.
  (loadHouse as jest.Mock).mockResolvedValue(snapshot({ house: { ...snapshot().house, name: 'Flat 4' } }));
  await act(() => router.navigate('/week'));
  await act(() => router.navigate('/house'));
  expect(await screen.findByRole('header', { name: 'Flat 4' })).toBeOnTheScreen();
});

it("says when it can't read the house, and tries again", async () => {
  (loadHouse as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  await renderPages({ 'house/index': HouseScreen }, '/house');
  expect(await screen.findByRole('alert')).toHaveTextContent(words('common.shell.unreadable'));
  await fireEvent.press(screen.getByRole('button', { name: words('common.shell.retry') }));
  expect(await screen.findByRole('header', { name: 'Flat 3' })).toBeOnTheScreen();
});

describe('on a laptop', () => {
  beforeEach(() => (useWindowDimensions as jest.Mock).mockReturnValue({ width: 1440, height: 900, scale: 1, fontScale: 1 }));

  it('puts settling up and Standings, History and The house in three columns, with no list of pages beside them', async () => {
    await open({ workspace: true });
    const columns = screen.getAllByTestId('house-columns-column');
    expect(columns).toHaveLength(3);
    expect(within(columns[0]).getByTestId('settle-up')).toBeOnTheScreen();
    expect(within(columns[0]).getByTestId('house-table')).toBeOnTheScreen();
    expect(within(columns[1]).getByText('History')).toBeOnTheScreen();
    expect(within(columns[2]).getByText('The house')).toBeOnTheScreen();
    expect(screen.queryByTestId('house-nav')).toBeNull();
    expect(screen.queryByTestId('house-shows')).toBeNull();
  });
});
