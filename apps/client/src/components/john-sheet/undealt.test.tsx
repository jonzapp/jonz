import { NEW_JOHN, type ListedJohn, type RecordJohn } from '@app/core';
import type { QueryClient } from '@tanstack/react-query';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { loadHouse } from '@/api/board';
import { loadHistory } from '@/api/history';
import { claimNextTurn, claimRoom } from '@/api/johns';
import type { RecordRows } from '@/api/record';
import type { JohnList } from '@/api/settings';
import { ToastProvider } from '@/components/toast';
import { listKey, recordKey } from '@/hooks/keys';
import { hoursFromNow as at } from '@/testing/clock';
import { assignment, snapshot } from '@/testing/house';
import { testQueryClient } from '@/testing/query';

import { JohnSheetProvider, useJohnSheet } from '.';

jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn(() => Promise.resolve(false)) }));
jest.mock('@/api/johns', () => ({ claimNextTurn: jest.fn(), claimRoom: jest.fn() }));
jest.mock('@/api/photos', () => ({ pickPhoto: jest.fn(), uploadProof: jest.fn() }));
jest.mock('@/api/wall', () => ({ signPhoto: jest.fn(), loadWall: jest.fn(), setReaction: jest.fn() }));
jest.mock('@/api/supabase', () => ({ supabase: {} }));
jest.mock('@/api/history', () => ({ loadHistory: jest.fn(), undoAction: jest.fn() }));

// The week before this one (2–8 Nov, as the house's clock has it), and this one.
const LAST = { id: 'wp', starts_on: '2026-11-02', starts_at: '2026-11-02T00:00:00Z', ends_at: '2026-11-09T00:00:00Z' };
const THIS = { id: 'w1', starts_on: '2026-11-09', starts_at: at(-48), ends_at: at(120) };

const john = (id: string, over: Partial<ListedJohn> = {}): ListedJohn => ({ ...NEW_JOHN, id, name: id, createdAt: '2026-10-01T00:00:00Z', ...over });
const LIST: JohnList = { johns: [john('oven', { name: 'Clean the oven' }), john('hob', { name: 'Wipe the hob', points: 3 })], kinds: [], groups: [] };

/** Sam's turn at the oven this week: what saying you did it last week counts as. */
const samsOven = { id: 'a5', user_id: 'sam', name: 'Clean the oven', points: 2, due_at: at(48) };
const turn = (over: Partial<RecordJohn> = {}): RecordJohn => ({
  ...samsOven,
  week_id: 'w1',
  john_id: 'oven',
  done_at: null,
  outcome: null,
  excused: false,
  covered_by: null,
  ...over,
});

function record(johns: RecordJohn[]): RecordRows {
  return {
    weeks: [LAST, THIS],
    shares: [
      { week_id: 'wp', user_id: 'priya', share: 2 },
      { week_id: 'wp', user_id: 'sam', share: 2 },
    ],
    johns,
    crew: [],
    away: [],
  };
}

/** Somewhere in the house: buttons that open the sheet on a John nobody was dealt. */
function Opener() {
  const sheet = useJohnSheet();
  return (
    <>
      {['undealt:wp:oven', 'undealt:wp:hob', 'undealt:wp:gone', 'undealt:w1:hob'].map((id) => (
        <Pressable key={id} accessibilityRole="button" onPress={() => sheet.open(id)}>
          <Text>{`Open ${id}`}</Text>
        </Pressable>
      ))}
    </>
  );
}

async function show(rows: RecordRows): Promise<QueryClient> {
  const client = testQueryClient();
  client.setQueryData(recordKey('h1'), rows);
  client.setQueryData(listKey('h1'), LIST);
  await render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <JohnSheetProvider houseId="h1" userId="priya">
          <Opener />
        </JohnSheetProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(loadHouse).toHaveBeenCalled());
  return client;
}

async function openOn(id: string) {
  await fireEvent.press(await screen.findByRole('button', { name: `Open ${id}` }));
  return screen.findByTestId('john-sheet-body');
}

beforeEach(() => {
  jest.clearAllMocks();
  (loadHouse as jest.Mock).mockResolvedValue(snapshot({ assignments: [assignment(), assignment({ ...samsOven, kind_name: null })] }));
  (loadHistory as jest.Mock).mockResolvedValue([]);
  (claimRoom as jest.Mock).mockResolvedValue(6);
  (claimNextTurn as jest.Mock).mockResolvedValue('a5');
});

describe('a John nobody was dealt', () => {
  it("says so, and that saying you did it counts as its next turn: Sam's, who needn't do it", async () => {
    await show(record([turn()]));
    await openOn('undealt:wp:oven');
    expect(screen.getByRole('header', { name: 'Clean the oven' })).toBeOnTheScreen();
    expect(screen.getByTestId('john-sheet-when')).toHaveTextContent('Nobody was dealt it in 2–8 Nov');
    expect(await screen.findByTestId('undealt-body')).toHaveTextContent(
      'Did it that week? It counts as its next turn, Sam’s on Fri 13 Nov. Its 2 pts are yours, and Sam needn’t do it.',
    );
    expect(screen.getByTestId('undealt-done')).toHaveTextContent('I did this');
    expect(screen.getByTestId('undealt-with-help')).toHaveTextContent('Done with help');
  });

  it('says I did this as that turn, then moves on to it', async () => {
    await show(record([turn()]));
    await openOn('undealt:wp:oven');
    await fireEvent.press(await screen.findByTestId('undealt-done'));
    await waitFor(() => expect(claimNextTurn).toHaveBeenCalledWith('oven', 'wp', { crew: undefined, photoPath: undefined }));
    // The sheet now shows Sam's turn, the one it counted as.
    await waitFor(() => expect(screen.queryByTestId('undealt-body')).toBeNull());
    expect(screen.getByRole('header', { name: 'Clean the oven' })).toBeOnTheScreen();
    expect(screen.getByTestId('john-sheet-when')).not.toHaveTextContent('Nobody was dealt it');
  });

  it('with no turn dealt since, is done early: the next deal leaves it out', async () => {
    await show(record([]));
    await openOn('undealt:wp:hob');
    expect(await screen.findByTestId('undealt-body')).toHaveTextContent(
      'Did it that week? It counts as its next turn, so the next deal leaves it out. Its 3 pts are yours.',
    );
    await openOn('undealt:w1:hob');
    expect(screen.getByTestId('john-sheet-when')).toHaveTextContent('Nobody was dealt it this week');
    expect(await screen.findByTestId('undealt-body')).toHaveTextContent(/^Did it this week\?/);
  });

  it('only says so when its next turn was done, or past the cap', async () => {
    await show(record([turn({ done_at: at(-1), outcome: 'done' })]));
    await openOn('undealt:wp:oven');
    expect(screen.getByTestId('undealt-body')).toHaveTextContent('Its next turn, on Fri 13 Nov, was already done, so this can’t count: the house only needed it once.');
    expect(screen.queryByTestId('undealt-done')).toBeNull();
    expect(claimRoom).not.toHaveBeenCalled();

    (claimRoom as jest.Mock).mockResolvedValue(0);
    await openOn('undealt:wp:hob');
    await waitFor(() => expect(screen.getByTestId('undealt-body')).toHaveTextContent(/^You’re well ahead of the house/));
    expect(screen.queryByTestId('undealt-done')).toBeNull();
  });

  it('done with help: the roll call, with you on it, then whoever helped', async () => {
    await show(record([turn()]));
    await openOn('undealt:wp:oven');
    await fireEvent.press(await screen.findByTestId('undealt-with-help'));
    expect(screen.getAllByTestId('roll-call-holder')).toHaveLength(1);
    await fireEvent.press(screen.getByTestId('add-helper'));
    await fireEvent.press(screen.getByRole('button', { name: 'Sam' }));
    await fireEvent.press(screen.getByTestId('roll-call-done'));
    await waitFor(() => expect(claimNextTurn).toHaveBeenCalledWith('oven', 'wp', { crew: ['priya', 'sam'], photoPath: undefined }));
  });

  it('puts the sheet away for a John no longer on the list', async () => {
    const client = await show(record([]));
    await fireEvent.press(await screen.findByRole('button', { name: 'Open undealt:wp:gone' }));
    expect(screen.queryByTestId('john-sheet-body')).toBeNull();
    await act(() => client.setQueryData(listKey('h1'), { ...LIST, johns: [] }));
    expect(screen.queryByTestId('john-sheet-body')).toBeNull();
  });
});
