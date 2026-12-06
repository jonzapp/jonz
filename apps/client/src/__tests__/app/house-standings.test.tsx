import { wordsFor } from '@app/core';
import type { UseQueryResult } from '@tanstack/react-query';
import { screen, within } from 'expo-router/testing-library';
import { useWindowDimensions } from 'react-native';

import { loadRecord, type RecordRows } from '@/api/record';
import type { StakeRead } from '@/api/stake';
import { TableSection } from '@/components/house-page/table-section';
import { CHANGED_FADE } from '@/components/week/week-strip';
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

/** Last week: Priya on time and Sam's one missed, which an admin changed when `changed`. */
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

/** Standings on their own, before the Stake is read. */
function Standings() {
  const view = { snapshot: snapshot({ assignments: [] }), now: NOW, me: null } as unknown as HouseView;
  return <TableSection userId="priya" view={view} stake={{ data: undefined } as UseQueryResult<StakeRead>} />;
}

beforeEach(() => {
  jest.clearAllMocks();
  (useWindowDimensions as jest.Mock).mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
});

/** Sam's missed week's bar on the grid, not the key's. */
async function samsMissedBar() {
  const rows = await screen.findAllByTestId('record-row');
  return within(rows[rows.length - 1]!).getByTestId('bar-missed', { includeHiddenElements: true });
}

it("draws a week an admin changed paler, and names a paler bar in Standings' key", async () => {
  (loadRecord as jest.Mock).mockResolvedValue(rows(true));
  await renderPages({ index: Standings }, '/');
  const key = within(await screen.findByTestId('record-key'));
  expect(await samsMissedBar()).toHaveStyle({ opacity: CHANGED_FADE });
  expect(key.getByText(words('week.record.changed'))).toBeOnTheScreen();
});

it('draws every bar at full strength, with nothing about changes in the key, when nothing was changed', async () => {
  (loadRecord as jest.Mock).mockResolvedValue(rows(false));
  await renderPages({ index: Standings }, '/');
  const key = within(await screen.findByTestId('record-key'));
  expect(await samsMissedBar()).not.toHaveStyle({ opacity: CHANGED_FADE });
  expect(key.queryByText(words('week.record.changed'))).toBeNull();
});

it('says a week an admin let off doesn\'t count, without a second line about changes', async () => {
  const letOff = rows(false);
  letOff.johns = [letOff.johns[0]!, { ...letOff.johns[1]!, outcome: 'excused', excused: true, changed_by: 'priya' }];
  (loadRecord as jest.Mock).mockResolvedValue(letOff);
  await renderPages({ index: Standings }, '/');
  const key = within(await screen.findByTestId('record-key'));
  expect(key.getByText(words('week.record.parts.letOff'))).toBeOnTheScreen();
  expect(key.queryByText(words('week.record.changed'))).toBeNull();
  expect(screen.getByText(/1 doesn’t count/)).toBeOnTheScreen();
});

it('says nothing has been dealt yet once, with no rows or key, before the first deal', async () => {
  (loadRecord as jest.Mock).mockResolvedValue({ weeks: [], shares: [], johns: [], away: [] });
  await renderPages({ index: Standings }, '/');
  expect(await screen.findByTestId('table-nothing-yet')).toHaveTextContent(words('week.record.nothingYet'));
  expect(screen.getAllByText(words('week.record.nothingYet'))).toHaveLength(1);
  expect(screen.queryByTestId('record-row')).toBeNull();
  expect(screen.queryByTestId('record-key')).toBeNull();
});
