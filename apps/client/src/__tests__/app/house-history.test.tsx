import { wordsFor } from '@app/core';
import { screen, within } from 'expo-router/testing-library';
import { useWindowDimensions } from 'react-native';

import { loadRecord, type RecordRows } from '@/api/record';
import { HistorySection } from '@/components/house-page/history-section';
import type { HouseView } from '@/hooks/use-house';
import { hoursFromNow as at, NOW } from '@/testing/clock';
import { snapshot } from '@/testing/house';
import { renderPages } from '@/testing/pages';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/record', () => ({ loadRecord: jest.fn() }));
jest.mock('@/api/supabase', () => ({ supabase: {} }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ session: { user: { id: 'priya' } }, house: { id: 'h1', name: 'Flat 3' } }),
}));

/** Last week: Priya on time, Sam's one missed, unless `changed`, when an admin changed Sam's. */
function rows(changed: boolean): RecordRows {
  const john = (id: string, userId: string, extra: object) => ({
    id,
    week_id: 'w0',
    user_id: userId,
    name: `John ${id}`,
    points: 2,
    due_at: at(-150),
    done_at: null,
    outcome: 'done',
    excused: false,
    covered_by: null,
    ...extra,
  });
  return {
    weeks: [{ id: 'w0', starts_on: at(-216).slice(0, 10), starts_at: at(-216), ends_at: at(-48) }],
    shares: [
      { week_id: 'w0', user_id: 'priya', share: 2 },
      { week_id: 'w0', user_id: 'sam', share: 2 },
    ],
    johns: [john('a', 'priya', {}), john('b', 'sam', { outcome: 'missed', changed_by: changed ? 'priya' : null })],
    away: [],
  };
}

function History() {
  const view = { snapshot: snapshot({ assignments: [] }), now: NOW, me: null } as unknown as HouseView;
  return <HistorySection houseId="h1" userId="priya" view={view} stake={null} />;
}

beforeEach(() => {
  jest.clearAllMocks();
  (useWindowDimensions as jest.Mock).mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
});

it("names the amber dot in History's key when an admin changed a result", async () => {
  (loadRecord as jest.Mock).mockResolvedValue(rows(true));
  await renderPages({ index: History }, '/');
  const key = within(await screen.findByTestId('record-key'));
  expect(screen.getAllByTestId('bar-changed', { includeHiddenElements: true }).length).toBeGreaterThan(0);
  expect(key.getByText(words('week.record.changed'))).toBeOnTheScreen();
});

it('leaves the dot out of the key when nothing was changed', async () => {
  (loadRecord as jest.Mock).mockResolvedValue(rows(false));
  await renderPages({ index: History }, '/');
  const key = within(await screen.findByTestId('record-key'));
  expect(key.queryByText(words('week.record.changed'))).toBeNull();
});
