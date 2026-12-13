import { buildStake, NEW_JOHN, wordsFor, type HistoryRow } from '@app/core';
import { QueryClientProvider } from '@tanstack/react-query';
import { Slot } from 'expo-router';
import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Share, useWindowDimensions } from 'react-native';

import { loadHouse } from '@/api/board';
import { addOnCallTimes } from '@/api/flags';
import { catchUp } from '@/api/house';
import { loadMonthPicture } from '@/api/month-picture';
import { loadRecord, type RecordRows } from '@/api/record';
import { loadJohnList } from '@/api/settings';
import { loadStake, type StakeRead } from '@/api/stake';
import { loadTable } from '@/api/table';
import StakeScreen from '@/app/(house)/house/stake';
import RecordPersonScreen from '@/app/(house)/week/record/[userId]';
import RecordScreen from '@/app/(house)/week/record/index';
import { JohnSheetProvider } from '@/components/john-sheet';
import { ToastProvider } from '@/components/toast';
import { LookProvider } from '@/hooks/look';
import { assignment, snapshot } from '@/testing/house';
import { untilRead } from '@/testing/pages';
import { testQueryClient } from '@/testing/query';
import { hoursFromNow as at } from '@/testing/clock';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/flags', () => ({ addOnCallTimes: jest.fn(() => Promise.resolve(['t1', 't2'])) }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn() }));
jest.mock('@/api/month-picture', () => ({ loadMonthPicture: jest.fn() }));
jest.mock('@/api/record', () => ({ loadRecord: jest.fn(), loadDealWhy: jest.fn(() => Promise.resolve(null)) }));
jest.mock('@/api/settings', () => ({ loadJohnList: jest.fn() }));
jest.mock('@/api/johns', () => ({ ...jest.requireActual('@/api/johns'), claimRoom: jest.fn(() => Promise.resolve(6)) }));
jest.mock('@/api/stake', () => ({ loadStake: jest.fn() }));
jest.mock('@/api/table', () => ({ loadTable: jest.fn() }));
jest.mock('@/api/supabase', () => ({ supabase: {} }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));

const PHONE = { width: 390, height: 844, scale: 1, fontScale: 1 };
const LAPTOP = { width: 1440, height: 900, scale: 1, fontScale: 1 };
jest.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ session: { user: { id: 'priya' } }, house: { id: 'h1', name: 'Flat 3' } }),
}));

const week = (id: string, startsIn: number) => ({
  id,
  starts_on: at(startsIn).slice(0, 10),
  starts_at: at(startsIn),
  ends_at: at(startsIn + 168),
});

/** This week on the board, as the record has it: Sam's John c, done late, and Priya's still to do. */
const THIS_WEEK = snapshot({
  assignments: [
    assignment({ id: 'c', user_id: 'sam', name: 'John c', due_at: at(-20), done_at: at(-10), outcome: 'late' }),
    assignment({ id: 'd', name: 'Hoover the stairs', due_at: at(30) }),
  ],
});

/** Two weeks: last week Priya on time and Sam missed one Priya covered; this week Sam late. */
function rows(): RecordRows {
  const john = (id: string, weekId: string, userId: string, extra: object) => ({
    id,
    week_id: weekId,
    user_id: userId,
    name: `John ${id}`,
    points: 2,
    due_at: at(weekId === 'w0' ? -150 : -20),
    done_at: null,
    outcome: 'done',
    excused: false,
    covered_by: null,
    ...extra,
  });
  return {
    weeks: [week('w1', -48), week('w0', -216)],
    shares: ['w0', 'w1'].flatMap((w) => [
      { week_id: w, user_id: 'priya', share: 2 },
      { week_id: w, user_id: 'sam', share: 2 },
    ]),
    johns: [
      john('a', 'w0', 'priya', { done_at: at(-160) }),
      john('b', 'w0', 'sam', { outcome: 'covered', covered_by: 'priya' }),
      john('c', 'w1', 'sam', { outcome: 'late' }),
    ],
    away: [],
    // The ledger's points lines for them: each week's share, and the work on each John (Priya's cover of b is hers).
    points: [
      ...['w0', 'w1'].flatMap((w) => ['priya', 'sam'].map((u) => ({ week_id: w, assignment_id: null, user_id: u, points: -2 }))),
      { week_id: 'w0', assignment_id: 'a', user_id: 'priya', points: 2 },
      { week_id: 'w0', assignment_id: 'b', user_id: 'priya', points: 2 },
      { week_id: 'w1', assignment_id: 'c', user_id: 'sam', points: 2 },
    ],
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  (useWindowDimensions as jest.Mock).mockReturnValue(PHONE);
  (loadHouse as jest.Mock).mockResolvedValue(THIS_WEEK);
  (loadStake as jest.Mock).mockResolvedValue(stakeRead([], []));
  (catchUp as jest.Mock).mockResolvedValue(false);
  (loadRecord as jest.Mock).mockResolvedValue(rows());
  // Every John on the list was dealt, unless a test says otherwise.
  (loadJohnList as jest.Mock).mockResolvedValue({ johns: [], kinds: [], groups: [] });
  (loadTable as jest.Mock).mockResolvedValue({
    month: '2026-10',
    monthTable: [],
    balances: [
      { userId: 'sam', balance: -2, weeksToEven: 2 },
      { userId: 'priya', balance: 2, weeksToEven: 0 },
    ],
  });
});

/** The Stake as the page reads it: whatever buildStake makes of the ledger, and the ledger itself. */
function stakeRead(ledger: HistoryRow[], closedMonths: string[]): StakeRead {
  const built = buildStake({ ledger, closedMonths, memberIds: ['priya', 'sam'], stakeMinor: 2000, month: '2026-11' });
  return { ...built, ledger, closedMonths };
}

const entry = (id: number, userId: string, kind: string, amountMinor: number, john: HistoryRow['john'] = null): HistoryRow => ({
  id,
  user_id: userId,
  kind,
  amount_minor: amountMinor,
  month: '2026-10',
  counterparty_user_id: null,
  created_at: '2026-11-01T00:05:00Z',
  john,
});

/** Open the Track record at `url`, as the house layout has it: the toasts and the one John sheet around it. */
async function show(url: string) {
  const client = testQueryClient();
  await renderRouter(
    {
      _layout: () => (
        <QueryClientProvider client={client}>
          <LookProvider>
            <ToastProvider>
              <JohnSheetProvider houseId="h1" userId="priya">
                <Slot />
              </JohnSheetProvider>
            </ToastProvider>
          </LookProvider>
        </QueryClientProvider>
      ),
      'week/record/index': RecordScreen,
      'week/record/[userId]': RecordPersonScreen,
      'house/stake': StakeScreen,
    },
    { initialUrl: url },
  );
  await untilRead(words);
}

const weeks = () => screen.getAllByTestId('record-week');

it('shows everyone a bar a week this month, best on time first, with the way back to Week', async () => {
  await show('/week/record');
  const bar = within(screen.getByTestId('title-bar'));
  expect(bar.getByRole('header', { name: words('week.record.title') })).toBeOnTheScreen();
  expect(bar.getByRole('button', { name: words('common.shell.backTo', { place: words('common.section.week') }) })).toBeOnTheScreen();

  const records = await screen.findAllByTestId('record-row');
  expect(records.map((r) => r.props.accessibilityLabel)).toEqual([
    `${words('house.page.you')}, 100% on time, 1 on time, covered 1`,
    'Sam, 0% on time, 0 on time, 1 late, 1 missed',
  ]);
  expect(within(records[1]).getAllByTestId(/^bar-/, { includeHiddenElements: true }).map((b) => b.props.testID)).toEqual(['bar-missed', 'bar-late']);
  // No Year: Week and Month only.
  expect(within(screen.getByTestId('record-span')).getAllByRole('radio').map((r) => r.props.accessibilityLabel ?? r.props['aria-label'])).toHaveLength(2);
  expect(within(screen.getByTestId('record-key')).getByText(words('week.record.parts.missed'))).toBeOnTheScreen();
});

it('says when week 1 starts, with just a name and a dash a row, before there is a week to show', async () => {
  (loadRecord as jest.Mock).mockResolvedValue({ ...rows(), weeks: [week('w2', 30)], johns: [], shares: [] });
  await show('/week/record?span=month');
  const records = await screen.findAllByTestId('record-row');
  expect(screen.getByTestId('record-section')).toHaveTextContent(/Week 1 starts/);
  expect(screen.queryByText(words('week.record.nothingYet'))).toBeNull();
  // No empty strip, no "0 on time".
  expect(within(records[0]).queryByTestId(/^bar-/, { includeHiddenElements: true })).toBeNull();
  expect(within(records[0]).queryByText(/on time/)).toBeNull();
});

it('switches the span, and the Johns under the grid with it', async () => {
  await show('/week/record');
  expect(weeks()).toHaveLength(2);
  expect(within(screen.getByTestId('record-johns')).getByText(words('week.record.johnsIn', { period: 'November 2026' }))).toBeOnTheScreen();
  await fireEvent.press(within(screen.getByTestId('record-span')).getByRole('radio', { name: words('week.record.spans.week') }));
  await waitFor(() => expect(screen.getByText(words('week.record.introWeek'))).toBeOnTheScreen());
  const sam = (await screen.findAllByTestId('record-row'))[0];
  expect(sam.props.accessibilityLabel).toMatch(/^Sam/);
  // A bar per John this week, in the same columns as everyone's.
  expect(within(sam).getAllByTestId(/^bar-/, { includeHiddenElements: true }).map((b) => b.props.testID)).toEqual(['bar-late']);
  expect(weeks()).toHaveLength(1);
  expect(within(screen.getByTestId('record-johns')).getByText(words('week.record.johnsThisWeek'))).toBeOnTheScreen();
});

it("lists the span's Johns a week at a time, newest first, the finished ones folded, each opening its sheet", async () => {
  await show('/week/record');
  const [now, before] = weeks();
  expect(now).toHaveTextContent(new RegExp(`^${words('week.record.thisWeek')}1 done, 1 to go`));
  // Whose it is leads its meta line; this week's come from the board, live.
  expect(within(now).getByTestId('record-john')).toHaveTextContent(/^PRHoover the stairsYou, Bins /);
  expect(within(within(now).getByTestId('record-john')).getByTestId('kind-tag')).toHaveTextContent('Bins');
  // An ended week: nothing in it can still be done on time.
  expect(before).toHaveTextContent(/^2–9 Nov2 done/);
  expect(within(before).queryByTestId('record-john')).toBeNull();
  await fireEvent.press(within(before).getByTestId('done-fold'));
  const past = within(before).getAllByTestId('record-john');
  expect(past).toHaveLength(2);
  const b = past.find((r) => within(r).queryByText('John b'))!;
  expect(b).toHaveTextContent(/^SAJohn bSam, covered by you/);

  // An earlier week's John opens its sheet too, from the record.
  await fireEvent.press(b);
  expect(await screen.findByTestId('john-sheet')).toHaveTextContent(/John b/);
});

it("folds the Johns nobody was dealt at each week's foot, each opening its sheet, and none with someone picked", async () => {
  (loadJohnList as jest.Mock).mockResolvedValue({ johns: [{ ...NEW_JOHN, id: 'oven', name: 'Clean the oven', createdAt: at(-1000) }], kinds: [], groups: [] });
  await show('/week/record');
  const [now, before] = weeks();
  expect(await within(now).findByTestId('undealt-fold')).toHaveTextContent('Not dealt this week (1)');
  const fold = within(before).getByTestId('undealt-fold');
  expect(fold).toHaveTextContent('Not dealt that week (1)');
  await fireEvent.press(fold);
  const row = within(before).getByTestId('undealt-row');
  expect(row).toHaveTextContent('Clean the oven2 pts');

  // Its sheet says what saying you did it counts as: nobody has been dealt it since, so it's done early.
  await fireEvent.press(row);
  const sheet = within(await screen.findByTestId('john-sheet'));
  expect(sheet.getByTestId('john-sheet-when')).toHaveTextContent(/^Nobody was dealt it in /);
  expect(await sheet.findByTestId('undealt-body')).toHaveTextContent(
    'Did it that week? It counts as its next turn, so the next deal leaves it out. Its 2 pts are yours.',
  );

  await fireEvent.press((await screen.findAllByTestId('record-row'))[1]);
  await waitFor(() => expect(screen.queryByTestId('undealt-fold')).toBeNull());
});

describe('on-call Johns', () => {
  const BIN = { ...NEW_JOHN, id: 'bin', name: 'Kitchen bin', when: 'on_call' as const, createdAt: at(-1000) };

  beforeEach(() => {
    // This week Priya is on call: one time flagged and done, one added afterwards (done the moment it was flagged).
    (loadHouse as jest.Mock).mockResolvedValue({
      ...THIS_WEEK,
      assignments: [
        ...THIS_WEEK.assignments,
        assignment({ id: 'f1', name: 'Kitchen bin', john_id: 'bin', flagged_at: at(-30), flagged_by: 'sam', due_at: at(-18), done_at: at(-29) }),
        assignment({ id: 'f2', name: 'Kitchen bin', john_id: 'bin', flagged_at: at(-5), flagged_by: 'priya', due_at: at(7), done_at: at(-5) }),
      ],
    });
    // Last week Sam was, and missed the one time it was flagged.
    const record = rows();
    (loadRecord as jest.Mock).mockResolvedValue({
      ...record,
      johns: [
        ...record.johns,
        { ...record.johns[1], id: 'f0', name: 'Kitchen bin', john_id: 'bin', covered_by: null, outcome: 'missed', flagged_at: at(-170), due_at: at(-158) },
      ],
      onCall: [
        { week_id: 'w1', john_id: 'bin', user_id: 'priya', name: 'Kitchen bin' },
        { week_id: 'w0', john_id: 'bin', user_id: 'sam', name: 'Kitchen bin' },
      ],
    });
    (loadJohnList as jest.Mock).mockResolvedValue({ johns: [BIN], kinds: [], groups: [] });
  });

  it('gathers its turns under one row a week, saying who was on call and how they went', async () => {
    await show('/week/record');
    const [now, before] = weeks();
    // Its line counts each time, as the bars do.
    expect(now).toHaveTextContent(new RegExp(`^${words('week.record.thisWeek')}3 done, 1 to go`));
    expect(await within(now).findByTestId('on-call-row')).toHaveTextContent(/^PRKitchen binYou’re on call, 2 done$/);
    expect(within(before).getByTestId('on-call-row')).toHaveTextContent(/^SAKitchen binSam was on call, 1 missed$/);
    // No turn is a row of its own.
    await fireEvent.press(within(now).getByTestId('done-fold'));
    expect(within(now).queryAllByText('Kitchen bin')).toHaveLength(1);
  });

  it('opens a sheet listing each time, each opening its own sheet, and adds the times nobody marked', async () => {
    await show('/week/record');
    const [now] = weeks();
    await fireEvent.press(await within(now).findByTestId('on-call-row'));
    const sheet = within(await screen.findByTestId('john-sheet'));
    expect(sheet.getByTestId('john-sheet-when')).toHaveTextContent('You’re on call this week');
    expect(sheet.getByTestId('on-call-turns')).toHaveTextContent(/^Each time it was needed \(2\)/);
    const [first, second] = sheet.getAllByTestId('on-call-turn');
    expect(first).toHaveTextContent(/You, done /);
    expect(second).toHaveTextContent(/You, added afterwards$/);

    // How many, then Add: the sheet's one amber button.
    expect(sheet.getByTestId('on-call-add')).toHaveTextContent(/^Did it more times\?Add the times you did it and didn’t mark\. Each counts this week, done on time, and shows on the Wall\./);
    await fireEvent.press(sheet.getByLabelText('More: How many'));
    await fireEvent.press(sheet.getByText('Add 2 times'));
    await waitFor(() => expect(addOnCallTimes).toHaveBeenCalledWith('bin', 'w1', 2));
    expect(await sheet.findByText('Add 1 time')).toBeTruthy();

    // A time opens its own sheet in its place, where its Undo is.
    await fireEvent.press(sheet.getAllByTestId('on-call-turn')[0]);
    const turn = within(await screen.findByTestId('john-sheet'));
    expect(turn.getByTestId('john-sheet-name')).toHaveTextContent('Kitchen bin');
    expect(turn.queryByTestId('on-call-turns')).toBeNull();
  });

  it("lets an admin add someone else's times in an earlier week, and says nobody flagged it when nobody did", async () => {
    const record = rows();
    (loadRecord as jest.Mock).mockResolvedValue({ ...record, onCall: [{ week_id: 'w0', john_id: 'bin', user_id: 'sam', name: 'Kitchen bin' }] });
    await show('/week/record');
    const before = weeks()[1];
    const row = await within(before).findByTestId('on-call-row');
    expect(row).toHaveTextContent(/Sam was on call, not needed$/);
    await fireEvent.press(row);
    const sheet = within(await screen.findByTestId('john-sheet'));
    expect(sheet.getByTestId('john-sheet-when')).toHaveTextContent(/^Sam was on call /);
    expect(sheet.getByTestId('on-call-turns')).toHaveTextContent('Each time it was needed (0)Nobody flagged it.');
    expect(sheet.getByTestId('on-call-add')).toHaveTextContent(/^Did Sam do it more times\?Add the times Sam did it and nobody marked\. Each counts in that week/);
    await fireEvent.press(sheet.getByText('Add 1 time'));
    await waitFor(() => expect(addOnCallTimes).toHaveBeenCalledWith('bin', 'w0', 1));
  });
});

it('picks a person from the grid on a phone: their row marked, where their points come from under it, and only their Johns', async () => {
  await show('/week/record');
  await fireEvent.press((await screen.findAllByTestId('record-row'))[1]);
  expect(screen).toHaveSearchParams({ who: 'sam' });
  const breakdown = within(await screen.findByTestId('record-breakdown'));
  expect(breakdown.getByText('Sam')).toBeOnTheScreen();
  expect(breakdown.getByTestId('record-line-share')).toHaveTextContent(/Their share.*A part of every John they share.*−4/);
  expect(breakdown.getByTestId('record-line-late')).toHaveTextContent(/Done late.*\+2/);
  expect(breakdown.getByTestId('record-line-missed')).toHaveTextContent(/Missed.*A miss counts for nobody.*0/);
  expect(breakdown.getByTestId('record-total')).toHaveTextContent(/^Sam[^,]*’s total.*−2$/);
  // Their Johns are the list's, so a line doesn't open onto them again.
  await fireEvent.press(breakdown.getByTestId('record-line-missed'));
  expect(breakdown.queryByTestId('record-john')).toBeNull();
  expect(screen.getAllByTestId('record-row')[1].props['aria-current']).toBe(true);

  // Only Sam's Johns: Priya's still to do has gone, and the Select says whose.
  expect(screen.queryByText('Hoover the stairs')).toBeNull();
  expect(screen.getByTestId('record-who')).toHaveTextContent('Sam');
  expect(weeks()).toHaveLength(2);
  // Everyone again, from the Select.
  await fireEvent.press(screen.getByTestId('record-who'));
  await fireEvent.press(screen.getByRole('radio', { name: words('week.record.everyone') }));
  await waitFor(() => expect(screen.queryByTestId('record-breakdown')).toBeNull());
  expect(screen.getByText('Hoover the stairs')).toBeOnTheScreen();
});

it('on a laptop, shows your points beside everything until you pick someone, then theirs, and the Johns as Week’s table', async () => {
  (useWindowDimensions as jest.Mock).mockReturnValue(LAPTOP);
  await show('/week/record');
  const beside = within(await screen.findByTestId('record-pair-end'));
  expect(await beside.findByTestId('record-breakdown')).toHaveTextContent(/Priya \(you\)/);
  expect(beside.getByTestId('record-total')).toHaveTextContent(new RegExp(`^${words('week.record.totalYou')}`));
  expect(beside.getByTestId('record-line-share')).toHaveTextContent(/Your share.*A part of every John you share/);
  expect(within(screen.getByTestId('record-pair-start')).getAllByTestId('week-table')).toHaveLength(2);

  const [, sam] = within(screen.getByTestId('record-pair-start')).getAllByTestId('record-row');
  await fireEvent.press(sam);
  await waitFor(() => expect(beside.getByTestId('record-total')).toHaveTextContent(/−2$/));
  expect(beside.getByTestId('record-breakdown')).toHaveTextContent(/Sam/);
  const rowsNow = screen.getAllByTestId('record-row');
  expect(rowsNow[1].props['aria-current']).toBe(true);
  expect(rowsNow[0].props['aria-current']).toBeUndefined();
});

it("lands an old link to someone's own page on the Track record with them picked", async () => {
  await show('/week/record/sam?span=year');
  expect(await screen.findByTestId('record-screen')).toBeOnTheScreen();
  expect(screen).toHaveSearchParams({ who: 'sam', span: 'month' });
  expect(await screen.findByTestId('record-total')).toHaveTextContent(/−2$/);
});

/** The two weeks, and one in October before them: Sam missed his, Priya did hers on time. */
function withOctober(): RecordRows {
  const base = rows();
  const oct = week('wo', -24 * 30);
  const john = (id: string, userId: string, outcome: string) => ({
    id, week_id: 'wo', user_id: userId, name: `John ${id}`, points: 2, due_at: at(-24 * 29), done_at: null, outcome, excused: false, covered_by: null,
  });
  return {
    ...base,
    weeks: [...base.weeks, oct],
    johns: [...base.johns, john('o1', 'priya', 'done'), john('o2', 'sam', 'missed')],
    points: [...(base.points ?? []), { week_id: 'wo', assignment_id: 'o1', user_id: 'priya', points: 2 }],
  };
}

/** Picks one from the Select beside the grid's heading. */
async function pickPeriod(name: string) {
  await fireEvent.press(screen.getByTestId('record-at'));
  await fireEvent.press(screen.getByRole('radio', { name }));
}

it('goes back to an earlier month from the Select beside the heading, its Johns with it', async () => {
  (loadRecord as jest.Mock).mockResolvedValue(withOctober());
  await show('/week/record?span=month');
  expect(within(screen.getByTestId('record-section')).getByText(words('week.record.everyone'))).toBeOnTheScreen();
  expect(screen.getByTestId('record-at')).toHaveTextContent('November 2026');

  await pickPeriod('October 2026');
  expect(screen).toHavePathname('/week/record');
  await waitFor(() => expect(screen.getByTestId('record-at')).toHaveTextContent('October 2026'));
  const records = screen.getAllByTestId('record-row');
  expect(records.map((r) => r.props.accessibilityLabel)).toEqual([
    `${words('house.page.you')}, 100% on time, 1 on time`,
    'Sam, 0% on time, 0 on time, 1 missed',
  ]);
  // A past month has no week going on, so the key doesn't speak of one outlined.
  expect(within(screen.getByTestId('record-key')).getByText(words('week.record.introPast'))).toBeOnTheScreen();
  expect(within(screen.getByTestId('record-johns')).getByText(words('week.record.johnsIn', { period: 'October 2026' }))).toBeOnTheScreen();
  expect(weeks()).toHaveLength(1);
  expect(weeks()[0]).toHaveTextContent(/1 done, 1 missed/);
});

it('starts the new span from now when the span changes', async () => {
  (loadRecord as jest.Mock).mockResolvedValue(withOctober());
  await show('/week/record?span=month&at=2026-10');
  await waitFor(() => expect(screen.getByTestId('record-at')).toHaveTextContent('October 2026'));
  await fireEvent.press(within(screen.getByTestId('record-span')).getByRole('radio', { name: words('week.record.spans.week') }));
  expect(screen).toHaveSearchParams({ span: 'week' });
  await waitFor(() => expect(screen.getByTestId('record-at')).toHaveTextContent(words('week.record.thisWeek')));
});

describe("a closed month's money", () => {
  const LEDGER = [
    entry(1, 'sam', 'forfeit', -300, { name: 'John o2', outcome: 'missed', due_at: at(-24 * 29) }),
    entry(2, 'priya', 'share', 300),
  ];

  it('shows who lost what on its Month, and opens each person once in its sheet', async () => {
    (loadRecord as jest.Mock).mockResolvedValue(withOctober());
    (loadStake as jest.Mock).mockResolvedValue(stakeRead(LEDGER, ['2026-10']));
    await show('/week/record?span=month&at=2026-10');
    const money = within(await screen.findByTestId('month-money'));
    expect(money.getByText(words('house.stake.closed'))).toBeOnTheScreen();
    expect(money.getByTestId('month-money-row')).toHaveTextContent(
      `${words('house.stake.monthMoney', { month: 'October' })}${words('house.stake.lostLine', { people: 'Sam −£3' })}`,
    );
    await fireEvent.press(money.getByTestId('month-money-row'));
    expect(screen).toHaveSearchParams({ span: 'month', at: '2026-10', money: '1' });
    const sheet = within(await screen.findByTestId('month-sheet'));
    expect(sheet.getAllByTestId('month-person').map((r) => r.props.accessibilityLabel ?? '')).toHaveLength(2);
    const [sam, priya] = sheet.getAllByTestId('month-person');
    expect(sam).toHaveTextContent(/^SASam1 missed−£3$/);
    expect(within(sam).getByLabelText(words('house.page.losing', { amount: '−£3' }))).toBeOnTheScreen();
    expect(priya).toHaveTextContent(`PR${words('house.page.you')}${words('house.stake.gotShare')}+£3`);
    expect(within(priya).getByLabelText(words('house.page.gaining', { amount: '+£3' }))).toBeOnTheScreen();
    // Priya is an admin: she can let everyone off it.
    expect(sheet.getByTestId('let-off-2026-10')).toBeOnTheScreen();
  });

  it('has no money row while its month is open', async () => {
    (loadStake as jest.Mock).mockResolvedValue(stakeRead(LEDGER, ['2026-10']));
    await show('/week/record?span=month');
    await waitFor(() => expect(loadStake).toHaveBeenCalled());
    expect(screen.queryByTestId('month-money')).toBeNull();
  });

  it("lands an old link to Money by month on the Track record's Month", async () => {
    await show('/house/stake');
    expect(await screen.findByTestId('record-screen')).toBeOnTheScreen();
    expect(screen).toHaveSearchParams({ span: 'month' });
  });
});

describe("the month's picture", () => {
  const PICTURE = { image: 'data:image/png;base64,iVBORw0KGgo=', fileName: 'jonz-flat-3-2026-10.png', alt: 'How October went at Flat 3.', width: 1080, height: 1350 };

  it('offers a month that is over as a picture under its bars, and shares it', async () => {
    (loadRecord as jest.Mock).mockResolvedValue(withOctober());
    (loadMonthPicture as jest.Mock).mockResolvedValue(PICTURE);
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await show('/week/record?span=month&at=2026-10');
    await fireEvent.press(await screen.findByRole('button', { name: words('week.picture.share', { month: 'October' }) }));
    const sheet = within(await screen.findByTestId('month-picture-sheet'));
    expect(sheet.getByText(words('email.month.headline', { month: 'October' }))).toBeOnTheScreen();
    expect(await sheet.findByLabelText(PICTURE.alt)).toBeOnTheScreen();
    expect(loadMonthPicture).toHaveBeenCalledWith('h1', '2026-10');
    // On a phone the share sheet saves it too: Save picture is the web's alone.
    expect(sheet.queryByTestId('month-picture-save')).toBeNull();
    await fireEvent.press(sheet.getByRole('button', { name: words('week.picture.sharePicture') }));
    expect(share).toHaveBeenCalledWith({ url: PICTURE.image, title: words('email.month.headline', { month: 'October' }) });
  });

  it('says so, with Try again, when the picture can\'t be read', async () => {
    (loadRecord as jest.Mock).mockResolvedValue(withOctober());
    (loadMonthPicture as jest.Mock).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(PICTURE);
    await show('/week/record?span=month&at=2026-10');
    await fireEvent.press(await screen.findByTestId('month-picture-open'));
    const sheet = within(await screen.findByTestId('month-picture-sheet'));
    await fireEvent.press(await sheet.findByRole('button', { name: words('common.shell.retry') }));
    expect(await sheet.findByLabelText(PICTURE.alt)).toBeOnTheScreen();
  });

  it('has none for the month going on', async () => {
    (loadRecord as jest.Mock).mockResolvedValue(withOctober());
    await show('/week/record?span=month');
    await waitFor(() => expect(screen.getByTestId('record-at')).toHaveTextContent('November 2026'));
    expect(screen.queryByTestId('month-picture-open')).toBeNull();
  });
});
