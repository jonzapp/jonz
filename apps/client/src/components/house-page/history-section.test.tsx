import { wordsFor } from '@app/core';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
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
    return view ? <HistorySection houseId="h1" view={view} stake={stake} /> : null;
  }
  await renderPages(
    {
      'house/index': Host,
      'house/stake': () => <Text>Stake page</Text>,
      'house/wall': () => <Text>Wall page</Text>,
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

it("leads only to other pages: everyone's last weeks are Standings', not drawn again here", async () => {
  await open();
  const section = within(screen.getByTestId('history-section'));
  expect(section.getByRole('header', { name: words('house.history.label') })).toBeOnTheScreen();
  expect(await section.findByTestId('to-record')).toBeOnTheScreen();
  expect(section.queryByTestId('record-grid')).toBeNull();
  expect(section.queryByText(words('house.history.lastWeeks', { weeks: 8 }))).toBeNull();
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
  await waitFor(() => expect(loadRecord).toHaveBeenCalled());
  await act(() => Promise.resolve());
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
