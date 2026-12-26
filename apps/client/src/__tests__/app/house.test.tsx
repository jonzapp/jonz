import { BIN_NIGHT, buildStake, type HistoryRow, stakeRules, wordsFor } from '@app/core';
import { router, Slot } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { Linking, Platform, Share, Text, useWindowDimensions } from 'react-native';

import { loadHouse } from '@/api/board';
import { catchUp } from '@/api/house';
import { loadJohnList, resetJoinCode } from '@/api/settings';
import { confirmPayment, loadStake, markPaid, type StakeRead } from '@/api/stake';
import * as Clipboard from 'expo-clipboard';
import { loadRecord, type RecordRows } from '@/api/record';
import HouseScreen from '@/app/(house)/house';
import { HouseWorkspace } from '@/components/house/workspace';
import { assignment, snapshot, KINDS } from '@/testing/house';
import { renderPages, untilRead } from '@/testing/pages';
import { hoursFromNow as at, NOW } from '@/testing/clock';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn() }));
jest.mock('@/api/kids', () => ({ addKid: jest.fn() }));
jest.mock('@/api/stake', () => ({ loadStake: jest.fn(), confirmPayment: jest.fn(), markPaid: jest.fn() }));
jest.mock('@/api/record', () => ({ loadRecord: jest.fn() }));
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

/** Eight weeks back to this one: Priya's Johns as `outcomes`, earliest first, Sam's as `sams` (on time unless said). */
function weeksOf(outcomes: (string | null)[], sams: (string | null)[] = []): RecordRows {
  const weeks = outcomes.map((_, i) => {
    const startsIn = -48 - 168 * (outcomes.length - 1 - i);
    return { id: `r${i}`, starts_on: at(startsIn).slice(0, 10), starts_at: at(startsIn), ends_at: at(startsIn + 168) };
  });
  const john = (i: number, userId: string, outcome: string | null) => ({
    id: `${userId}${i}`, week_id: `r${i}`, user_id: userId, name: 'Bins', points: 2, due_at: at(-48 - 168 * (outcomes.length - 1 - i) + 24),
    done_at: null, outcome, excused: false, covered_by: null,
  });
  const last = outcomes.length - 1;
  const johns = outcomes.flatMap((outcome, i) => [john(i, 'priya', outcome), john(i, 'sam', i === last ? null : (sams[i] ?? 'done'))]);
  return { weeks, shares: [], johns, crew: [], away: [] };
}

/** Priya on time every week; Sam late once. */
const RECORD = weeksOf(['done', 'done', 'done', 'done', 'done', 'done', 'done', null], [null, 'late']);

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
  // The Stake and everyone's weeks are read after the house itself.
  // Standings' money fills in once both are read, or the Stake says it couldn't be.
  await waitFor(() =>
    expect(
      screen.queryByText(words('house.page.stakeUnreadable')) ?? within(screen.getByTestId('house-table')).getAllByText(/£/)[0],
    ).toBeOnTheScreen(),
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  // The narrowest phone unless a test says otherwise.
  (useWindowDimensions as jest.Mock).mockReturnValue({ width: 360, height: 780, scale: 2, fontScale: 1 });
  const members = snapshot().members.map((m) => (m.userId === 'sam' ? { ...m, streak: 5, swapTokenCount: 1 } : m));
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
  (loadRecord as jest.Mock).mockResolvedValue(RECORD);
  (loadStake as jest.Mock).mockResolvedValue(OWED_TO_YOU);
  (loadJohnList as jest.Mock).mockResolvedValue({
    kinds: KINDS,
    johns: [
      { points: 3, everyWeeks: 1 },
      { points: 2, everyWeeks: 2 },
    ],
    groups: [],
  });
  (confirmPayment as jest.Mock).mockResolvedValue(undefined);
  (markPaid as jest.Mock).mockResolvedValue(undefined);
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

  it('marks what someone who has left owes received, as anyone\'s, the first one amber', async () => {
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
    const gone = screen
      .getAllByTestId('transfer')
      .find((t) => within(t).queryByText(new RegExp(words('house.page.owesYou', { name: words('common.shell.formerHousemate'), amount: '£2' }))))!;
    expect(gone).toHaveTextContent(new RegExp(words('house.page.paidHowYouLike')));
    expect(screen.getAllByRole('button', { name: /^Mark/ })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /^Mark/ })[0]).toHaveStyle({ backgroundColor: BIN_NIGHT.light.hivis });
    await fireEvent.press(within(gone).getByRole('button', { name: words('house.page.markReceivedFrom', { name: words('common.shell.formerHousemate'), amount: '£2' }) }));
    expect(confirmPayment).toHaveBeenCalledWith('h1', 'ben', 200);
  });

  it('marks what you owe someone who has left paid yourself, as Splitwise lets either side', async () => {
    (loadStake as jest.Mock).mockResolvedValue(
      stakeRead([entry(2, 'priya', 'forfeit', -200, '2026-09'), entry(1, 'ben', 'share', 200, '2026-09')], ['2026-09']),
    );
    await open();
    const transfer = screen.getByTestId('transfer');
    expect(transfer).toHaveTextContent(new RegExp(words('house.page.goneMarkPaid')));
    await fireEvent.press(
      within(transfer).getByRole('button', { name: words('house.page.markPaidTo', { name: words('house.page.formerHousemate'), amount: '£2' }) }),
    );
    expect(markPaid).toHaveBeenCalledWith('h1', { from: 'priya', to: 'ben', amount: 200 });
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
  it('lists everyone by their last 8 weeks, best on time first: You and first names, counts, what they hold, and the money at the end', async () => {
    await open();
    const table = within(screen.getByTestId('house-table'));
    expect(table.getByText(words('house.history.lastWeeks', { weeks: 8 }))).toBeOnTheScreen();
    const rows = table.getAllByTestId('record-row');
    expect(rows.map((row) => row.props.accessibilityLabel)).toEqual([
      `You, 100% on time, 7 on time, ${words('house.page.streak', { weeks: 3 })}, +£3`,
      `Sam, 86% on time, 6 on time, 1 late, ${words('house.page.streak', { weeks: 5 })}, ${words('house.page.swap')}, ${words('house.page.losing', { amount: '−£3' })}`,
    ]);
    // Each a bar a week, this one in outline while it runs.
    expect(within(rows[1]).getAllByTestId(/^bar-/, { includeHiddenElements: true }).map((b) => b.props.testID)).toEqual([
      'bar-clean', 'bar-late', 'bar-clean', 'bar-clean', 'bar-clean', 'bar-clean', 'bar-clean', 'bar-open',
    ]);
    // No week or month menu: the order is the place, and the points are the Week's.
    expect(screen.queryByTestId('table-span')).toBeNull();
  });

  it('sets money lost in hazard and says it to a screen reader, and only the one row is marked', async () => {
    await open();
    const [you, sam] = within(screen.getByTestId('house-table')).getAllByTestId('record-row');
    expect(within(sam).getByText('−£3')).toHaveStyle({ color: BIN_NIGHT.light.hazard });
    expect(within(sam).getByLabelText(words('house.page.losing', { amount: '−£3' }))).toBeOnTheScreen();
    expect(within(you).getByText('+£3')).not.toHaveStyle({ color: BIN_NIGHT.light.hazard });
  });

  it("says what a bar is, the colours that show and what the money is, as the grid's last line", async () => {
    await open();
    const key = within(within(screen.getByTestId('record-grid')).getByTestId('record-key'));
    expect(key.getByText(`${words('week.record.intro')} ${words('house.table.key.stake')}`)).toBeOnTheScreen();
    for (const mark of ['clean', 'late'] as const) expect(key.getByText(words(`week.record.parts.${mark}`))).toBeOnTheScreen();
    // This week's outline is in the sentence, so "Not done yet" needs no colour of its own.
    expect(key.queryByText(words('week.record.marks.open'))).toBeNull();
    expect(key.queryByText(words('week.record.parts.missed'))).toBeNull();
  });

  it("opens a housemate's page", async () => {
    await open();
    await fireEvent.press(within(screen.getByTestId('house-table')).getAllByTestId('record-row')[1]);
    expect(screen).toHavePathname('/house/people/sam');
    expect(screen.getByText('Person page')).toBeOnTheScreen();
  });

  it("says when it can't read everyone's weeks, and tries again", async () => {
    (loadRecord as jest.Mock).mockRejectedValue(new Error('offline'));
    await renderPages({ 'house/index': HouseScreen }, '/house');
    await untilRead(words);
    const table = within(screen.getByTestId('house-table'));
    expect(await table.findByRole('alert')).toBeOnTheScreen();
    (loadRecord as jest.Mock).mockResolvedValue(RECORD);
    await fireEvent.press(table.getByRole('button', { name: words('common.shell.retry') }));
    expect(await table.findAllByTestId('record-row')).toHaveLength(2);
  });

  it('shares the join code and the link to it', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    await open();
    await fireEvent.press(screen.getByTestId('invite'));
    expect(screen.getByTestId('invite-code')).toHaveTextContent('AB3DEF7H');
    expect(screen.getByTestId('invite-url')).toHaveTextContent(/\/join\/AB3DEF7H$/);
    await fireEvent.press(screen.getByTestId('share-invite'));
    // A sentence with the link beside it, once.
    const said = words('door.invite.shareMessage', { house: 'Flat 3' });
    const url = expect.stringMatching(/\/join\/AB3DEF7H$/);
    expect(share).toHaveBeenCalledWith({ title: words('door.invite.shareTitle', { house: 'Flat 3' }), message: said, url });
  });

  it("puts the link in the sentence on Android, whose share sheet sends the message alone", async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    await open();
    await fireEvent.press(screen.getByTestId('invite'));
    await fireEvent.press(screen.getByTestId('share-invite'));
    const [{ message }] = share.mock.calls[0] as [{ message: string }];
    expect(message.startsWith(`${words('door.invite.shareMessage', { house: 'Flat 3' })} http`)).toBe(true);
    expect(message.endsWith('/join/AB3DEF7H')).toBe(true);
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
