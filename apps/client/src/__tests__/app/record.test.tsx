import { wordsFor } from '@app/core';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { useWindowDimensions } from 'react-native';

import { loadHouse } from '@/api/board';
import { catchUp } from '@/api/house';
import { loadRecord, type RecordRows } from '@/api/record';
import { loadTable } from '@/api/table';
import RecordPersonScreen from '@/app/(house)/week/record/[userId]';
import RecordScreen from '@/app/(house)/week/record/index';
import { snapshot } from '@/testing/house';
import { renderPages, untilRead } from '@/testing/pages';
import { hoursFromNow as at } from '@/testing/clock';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn() }));
jest.mock('@/api/record', () => ({ loadRecord: jest.fn() }));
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
      john('a', 'w0', 'priya', {}),
      john('b', 'w0', 'sam', { outcome: 'covered', covered_by: 'priya' }),
      john('c', 'w1', 'sam', { outcome: 'late' }),
    ],
    away: [],
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  (useWindowDimensions as jest.Mock).mockReturnValue(PHONE);
  (loadHouse as jest.Mock).mockResolvedValue(snapshot({ assignments: [] }));
  (catchUp as jest.Mock).mockResolvedValue(false);
  (loadRecord as jest.Mock).mockResolvedValue(rows());
  (loadTable as jest.Mock).mockResolvedValue({
    month: '2026-10',
    monthTable: [],
    balances: [
      { userId: 'sam', balance: -2, weeksToEven: 2 },
      { userId: 'priya', balance: 2, weeksToEven: 0 },
    ],
  });
});

const PAGES = { 'week/record/index': RecordScreen, 'week/record/[userId]': RecordPersonScreen };

it('shows everyone a split bar a month over the last year, best on time first, with the way back to Week', async () => {
  await renderPages(PAGES, '/week/record?span=year');
  await untilRead(words);
  const bar = within(screen.getByTestId('title-bar'));
  expect(bar.getByRole('header', { name: words('week.record.title') })).toBeOnTheScreen();
  expect(bar.getByRole('button', { name: words('common.shell.backTo', { place: words('common.section.week') }) })).toBeOnTheScreen();

  const records = await screen.findAllByTestId('record-row');
  expect(records.map((r) => r.props.accessibilityLabel)).toEqual([
    `${words('house.page.you')}, 100% on time, 1 on time, covered 1`,
    'Sam, 0% on time, 0 on time, 1 late, 1 missed',
  ]);
  const parts = (row: (typeof records)[number]) =>
    [...new Set(within(row).getAllByTestId(/^part-/, { includeHiddenElements: true }).map((s) => s.props.testID))].sort();
  expect(within(records[0]).getAllByTestId('month-bar', { includeHiddenElements: true })).toHaveLength(12);
  expect(parts(records[0])).toEqual(['part-clean', 'part-covered']);
  expect(parts(records[1])).toEqual(['part-late', 'part-missed']);
  const key = within(screen.getByTestId('record-key'));
  expect(key.getByText(words('week.record.parts.missed'))).toBeOnTheScreen();
  expect(key.queryByText(words('week.record.marks.away'))).toBeNull();
});

it('says when week 1 starts, with just a name and a dash a row, before there is a week to show', async () => {
  (loadRecord as jest.Mock).mockResolvedValue({ ...rows(), weeks: [week('w2', 30)], johns: [], shares: [] });
  await renderPages(PAGES, '/week/record?span=month');
  await untilRead(words);
  const records = await screen.findAllByTestId('record-row');
  expect(screen.getByTestId('record-section')).toHaveTextContent(/Week 1 starts/);
  expect(screen.queryByText(words('week.record.nothingYet'))).toBeNull();
  // No empty strip, no "0 on time".
  expect(within(records[0]).queryByTestId(/^bar-/, { includeHiddenElements: true })).toBeNull();
  expect(within(records[0]).queryByText(/on time/)).toBeNull();
});

it('switches the span', async () => {
  await renderPages(PAGES, '/week/record?span=year');
  await untilRead(words);
  await fireEvent.press(within(screen.getByTestId('record-span')).getByRole('radio', { name: words('week.record.spans.week') }));
  await waitFor(() => expect(screen.getByText(words('week.record.introWeek'))).toBeOnTheScreen());
  const sam = (await screen.findAllByTestId('record-row'))[0];
  expect(sam.props.accessibilityLabel).toMatch(/^Sam/);
  // A bar per John this week, in the same columns as everyone's.
  expect(within(sam).getAllByTestId(/^bar-/, { includeHiddenElements: true }).map((b) => b.props.testID)).toEqual(['bar-late']);
  expect(within(screen.getByTestId('record-key')).getByText(words('week.record.parts.late'))).toBeOnTheScreen();
});

it("opens a person's breakdown, which adds up and opens onto its Johns", async () => {
  await renderPages(PAGES, '/week/record?span=year');
  await untilRead(words);
  await fireEvent.press((await screen.findAllByTestId('record-row'))[1]);
  const breakdown = within(await screen.findByTestId('record-breakdown'));
  expect(within(screen.getByTestId('title-bar')).getByRole('header', { name: 'Sam' })).toBeOnTheScreen();
  expect(breakdown.getByTestId('record-line-share')).toHaveTextContent(/Their share.*A part of every John they share.*−4/);
  expect(breakdown.getByTestId('record-total')).toHaveTextContent(/^Sam[^,]*’s total/);
  expect(breakdown.getByTestId('record-line-late')).toHaveTextContent(/Done late.*\+2/);
  expect(breakdown.getByTestId('record-line-missed')).toHaveTextContent(/Missed.*A miss counts for nobody.*0/);
  expect(breakdown.getByTestId('record-total')).toHaveTextContent(/−2$/);

  expect(breakdown.queryByTestId('record-john')).toBeNull();
  await fireEvent.press(breakdown.getByTestId('record-line-missed'));
  expect(breakdown.getByTestId('record-john')).toHaveTextContent(new RegExp(words('week.record.coveredIt', { name: words('week.record.you', { name: 'Priya' }) }).replace(/[()]/g, '\\$&')));

  // Where they stand against their fair share is Week's to say, not again here.
  expect(screen.queryByTestId('record-next')).toBeNull();
  expect(screen.queryByText(/the average/)).toBeNull();
});

it('on a laptop, opens your breakdown beside the grid, then whoever you click, on the same page', async () => {
  (useWindowDimensions as jest.Mock).mockReturnValue(LAPTOP);
  await renderPages(PAGES, '/week/record?span=year');
  await untilRead(words);
  const beside = within(await screen.findByTestId('record-pair-end'));
  expect(await beside.findByTestId('record-breakdown')).toHaveTextContent(/Priya \(you\)/);
  expect(beside.getByTestId('record-total')).toHaveTextContent(new RegExp(`^${words('week.record.totalYou')}`));
  // Your own breakdown speaks to you.
  expect(beside.getByTestId('record-line-share')).toHaveTextContent(/Your share.*A part of every John you share/);
  const [priya, sam] = within(screen.getByTestId('record-pair-start')).getAllByTestId('record-row');
  expect(priya.props['aria-current']).toBe(true);

  await fireEvent.press(sam);
  await waitFor(() => expect(beside.getByTestId('record-total')).toHaveTextContent(/−2$/));
  expect(beside.getByTestId('record-breakdown')).toHaveTextContent(/Sam/);
  expect(screen.getByTestId('record-screen')).toBeOnTheScreen();
  expect(screen.queryByTestId('record-person-screen')).toBeNull();
  const rows = screen.getAllByTestId('record-row');
  expect(rows[1].props['aria-current']).toBe(true);
  expect(rows[0].props['aria-current']).toBeUndefined();
});

it("on a laptop, a link to someone's page opens them beside the grid", async () => {
  (useWindowDimensions as jest.Mock).mockReturnValue(LAPTOP);
  await renderPages(PAGES, '/week/record/sam?span=year');
  await untilRead(words);
  expect(await screen.findByTestId('record-screen')).toBeOnTheScreen();
  expect(await within(screen.getByTestId('record-pair-end')).findByTestId('record-total')).toHaveTextContent(/−2$/);
  expect(screen.queryByTestId('record-person-screen')).toBeNull();
});

/** The two weeks, and one in October before them: Sam missed his, Priya did hers on time. */
function withOctober(): RecordRows {
  const base = rows();
  const oct = week('wo', -24 * 30);
  const john = (id: string, userId: string, outcome: string) => ({
    id, week_id: 'wo', user_id: userId, name: `John ${id}`, points: 2, due_at: at(-24 * 29), done_at: null, outcome, excused: false, covered_by: null,
  });
  return { ...base, weeks: [...base.weeks, oct], johns: [...base.johns, john('o1', 'priya', 'done'), john('o2', 'sam', 'missed')] };
}

/** Picks one from the Select beside the grid's heading. */
async function pickPeriod(name: string) {
  await fireEvent.press(screen.getByTestId('record-at'));
  await fireEvent.press(screen.getByRole('radio', { name }));
}

it('goes back to an earlier month from the Select beside the heading', async () => {
  (loadRecord as jest.Mock).mockResolvedValue(withOctober());
  await renderPages(PAGES, '/week/record?span=month');
  await untilRead(words);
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
});

it('starts the new span from now when the span changes', async () => {
  (loadRecord as jest.Mock).mockResolvedValue(withOctober());
  await renderPages(PAGES, '/week/record?span=month&at=2026-10');
  await untilRead(words);
  await waitFor(() => expect(screen.getByTestId('record-at')).toHaveTextContent('October 2026'));
  await fireEvent.press(within(screen.getByTestId('record-span')).getByRole('radio', { name: words('week.record.spans.year') }));
  expect(screen).toHaveSearchParams({ span: 'year' });
  // All three weeks are this year's: no earlier year to pick, so the heading names the span.
  await waitFor(() => expect(screen.getByTestId('record-section')).toHaveTextContent(/Last 12 months, 3 weeks/));
});

it("shows a person's own bars over the span on their page, with which month beside the heading", async () => {
  (loadRecord as jest.Mock).mockResolvedValue(withOctober());
  await renderPages(PAGES, '/week/record/sam?span=month&at=2026-10');
  await untilRead(words);
  const theirs = within(await screen.findByTestId('their-weeks'));
  expect(theirs.getByTestId('record-at')).toHaveTextContent('October 2026');
  // Their own row, only to read: it opens nothing.
  const [row] = theirs.getAllByTestId('record-row');
  expect(row.props.accessibilityLabel).toBe('Sam, 0% on time, 0 on time, 1 missed');
  expect(row.props.accessibilityRole).toBeUndefined();
  // The span it shows is the page's first line, under the bar.
  expect(within(screen.getByTestId('top-line')).getByText('October 2026')).toBeOnTheScreen();
  expect(await screen.findByTestId('record-total')).toHaveTextContent(/October 20260$/);
});
