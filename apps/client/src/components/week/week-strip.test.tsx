import { render, screen } from '@testing-library/react-native';

import { WeekStrip, type StripCell } from '@/components/week/week-strip';

const cells = (n: number): StripCell[] => Array.from({ length: n }, () => ({ mark: 'clean' as const }));

/** The strip's lines, each as how many children (bars or empty slots) it holds. */
async function lineSizes(testID: string) {
  const strip = await screen.findByTestId(testID, { includeHiddenElements: true });
  return strip.children.map((line) => (typeof line === 'string' ? 0 : line.children.length));
}

describe('WeekStrip', () => {
  it('fills the row with however few bars it has: one bar is the whole line', async () => {
    await render(<WeekStrip cells={cells(1)} testID="one" />);
    expect(await lineSizes('one')).toEqual([1]);
    await render(<WeekStrip cells={cells(4)} testID="four" />);
    expect(await lineSizes('four')).toEqual([4]);
  });

  it('wraps a long run onto as few lines as fit, shared out evenly', async () => {
    await render(<WeekStrip cells={cells(30)} testID="long" />);
    expect(await lineSizes('long')).toEqual([15, 15]);
    await render(<WeekStrip cells={cells(27)} testID="odd" />);
    expect(await lineSizes('odd')).toEqual([14, 13]);
  });

  it('keeps fixed slots with columns, the ones to come grey', async () => {
    await render(<WeekStrip cells={cells(3)} columns={8} toCome testID="today" />);
    expect(await lineSizes('today')).toEqual([8]);
    expect(screen.getAllByTestId('bar-none', { includeHiddenElements: true })).toHaveLength(5);
  });
});
