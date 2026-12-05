import { wordsFor } from '@app/core';
import { fireEvent, screen, within } from 'expo-router/testing-library';
import { Text } from 'react-native';

import { loadHouse } from '@/api/board';
import { loadRecord } from '@/api/record';
import type { StakeRead } from '@/api/stake';
import { useHouse } from '@/hooks/use-house';
import { hoursFromNow as at } from '@/testing/clock';
import { snapshot } from '@/testing/house';
import { renderPages } from '@/testing/pages';

import { HistorySection } from './history-section';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn() }));
jest.mock('@/api/record', () => ({ loadRecord: jest.fn() }));
jest.mock('@/api/supabase', () => ({ supabase: {} }));

/** The Stake as History reads it: only the months shared out matter here. */
const STAKE = { closedMonths: ['2026-08', '2026-10', '2026-09'] } as unknown as StakeRead;

/** History on its own, once the house is read, with the pages it leads to standing in as their names. */
async function open(stake: StakeRead | null = STAKE) {
  function Host() {
    const { view } = useHouse('h1', 'priya');
    return view ? <HistorySection houseId="h1" userId="priya" view={view} stake={stake} /> : null;
  }
  await renderPages(
    {
      'house/index': Host,
      'house/stake': () => <Text>Stake page</Text>,
      'house/wall': () => <Text>Wall page</Text>,
      'week/record/[userId]': () => <Text>Record page</Text>,
      'week/record/index': () => <Text>Track record page</Text>,
    },
    '/house',
  );
  await screen.findByTestId('history-section');
}

/** Ten weeks back to this one: Priya's Johns as `outcomes`, earliest first, Sam on time throughout. */
function weeksOf(outcomes: (string | null)[]) {
  const weeks = outcomes.map((_, i) => {
    const startsIn = -48 - 168 * (outcomes.length - 1 - i);
    return { id: `r${i}`, starts_on: at(startsIn).slice(0, 10), starts_at: at(startsIn), ends_at: at(startsIn + 168) };
  });
  const john = (i: number, userId: string, outcome: string | null) => ({
    id: `${userId}${i}`, week_id: `r${i}`, user_id: userId, name: 'Bins', points: 2, due_at: at(-48 - 168 * (outcomes.length - 1 - i) + 24),
    done_at: null, outcome, excused: false, covered_by: null,
  });
  const johns = outcomes.flatMap((outcome, i) => [john(i, 'priya', outcome), john(i, 'sam', i === outcomes.length - 1 ? null : 'done')]);
  return { weeks, shares: [], johns, crew: [], away: [] };
}

beforeEach(() => {
  jest.clearAllMocks();
  (loadHouse as jest.Mock).mockResolvedValue(snapshot());
  (loadRecord as jest.Mock).mockResolvedValue(weeksOf(['missed', 'missed', 'late', 'done', 'done', 'done', 'missed', 'done', 'done', null]));
});

it("shows everyone's last 8 weeks, best on time first, a bar a week", async () => {
  await open();
  const section = within(screen.getByTestId('history-section'));
  expect(section.getByRole('header', { name: words('house.history.label') })).toBeOnTheScreen();
  const rows = await screen.findAllByTestId('record-row');
  expect(section.getByText(words('house.history.lastWeeks', { weeks: 8 }))).toBeOnTheScreen();
  expect(rows.map((row) => row.props.accessibilityLabel)).toEqual([
    'Sam, 100% on time, 7 on time',
    // The two missed weeks at the start are older than 8 weeks, so they don't count.
    // A list says You and first names, as Standings and Week do.
    'You, 71% on time, 5 on time, 1 late, 1 missed',
  ]);
  expect(within(rows[1]).getAllByTestId(/^bar-/, { includeHiddenElements: true }).map((b) => b.props.testID)).toEqual([
    'bar-late', 'bar-clean', 'bar-clean', 'bar-clean', 'bar-missed', 'bar-clean', 'bar-clean', 'bar-open',
  ]);
});

it('says what a bar is and names the colours that show, as the grid\'s last line', async () => {
  await open();
  await screen.findAllByTestId('record-row');
  const key = within(screen.getByTestId('record-key'));
  expect(key.getByText(words('week.record.intro'))).toBeOnTheScreen();
  for (const mark of ['clean', 'late', 'missed'] as const) expect(key.getByText(words(`week.record.parts.${mark}`))).toBeOnTheScreen();
  // This week's outline is in the sentence, so "Not done yet" needs no colour of its own.
  expect(key.queryByText(words('week.record.marks.open'))).toBeNull();
  expect(key.queryByText(words('week.record.parts.away'))).toBeNull();
  // It's inside the grid, under its last row.
  expect(within(screen.getByTestId('record-grid')).getByTestId('record-key')).toBeOnTheScreen();
});

it("opens a housemate's track record from their row", async () => {
  await open();
  await fireEvent.press((await screen.findAllByTestId('record-row'))[0]);
  expect(screen).toHavePathname('/week/record/sam');
});

it('leads to the whole Track record, saying how far back it goes', async () => {
  await open();
  expect(await screen.findByTestId('to-record')).toHaveTextContent(
    `${words('house.history.record')}${words('house.history.recordMeta', { month: 'September 2026' })}`,
  );
  await fireEvent.press(within(screen.getByTestId('to-record')).getByRole('link'));
  expect(screen).toHavePathname('/week/record');
});

it('has no Track record row before the first week starts', async () => {
  (loadRecord as jest.Mock).mockResolvedValue({ weeks: [], shares: [], johns: [], crew: [], away: [] });
  await open();
  await screen.findAllByTestId('record-row');
  expect(screen.queryByTestId('to-record')).toBeNull();
});

it('leads to the money month by month, naming the last two months shared out, and to the Wall', async () => {
  await open();
  expect(screen.getByTestId('to-stake')).toHaveTextContent(
    `${words('house.history.money')}${words('house.history.moneyMeta', { months: 'September and October' })}`,
  );
  await fireEvent.press(within(screen.getByTestId('to-stake')).getByRole('link'));
  expect(screen).toHavePathname('/house/stake');
});

it('leads to the Wall', async () => {
  await open();
  expect(screen.getByTestId('to-wall')).toHaveTextContent(`${words('wall.page.title')}${words('house.history.wallMeta')}`);
  await fireEvent.press(within(screen.getByTestId('to-wall')).getByRole('link'));
  expect(screen).toHavePathname('/house/wall');
});

it('has no money row without a Stake to show', async () => {
  await open(null);
  expect(screen.queryByTestId('to-stake')).toBeNull();
  expect(screen.getByTestId('to-wall')).toBeOnTheScreen();
});
