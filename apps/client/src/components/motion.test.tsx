import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { Arrive, wave } from '@/components/motion';
import { Progress } from '@/components/progress';
import { WeekSummaryBar } from '@/components/week/summary';
import type { WeekSummary } from '@app/core';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { DROP, GROW, RISE } from '@/theme';

beforeEach(() => jest.useFakeTimers({ now: new Date('2026-11-11T12:00:00Z') }));
afterEach(() => {
  jest.useRealTimers();
  jest.mocked(useReduceMotion).mockReturnValue(true);
});

/** The device lets things move (tests otherwise see reduced motion, jest.setup.js). */
const moving = () => jest.mocked(useReduceMotion).mockReturnValue(false);

describe('a row of bars growing in', () => {
  it('grows one bar over 240ms', () => {
    const { total, bar } = wave(1);
    expect(total).toBe(240);
    expect(bar(0)).toEqual([0, 1]);
  });

  it('starts each bar after the one before it, oldest first, and has the whole row in within 600ms however long it is', () => {
    for (const count of [2, 8, 12, 52]) {
      const { total, bar } = wave(count);
      expect(total).toBeLessThanOrEqual(600);
      for (let i = 1; i < count; i++) expect(bar(i)[0]).toBeGreaterThan(bar(i - 1)[0]);
      // The last bar finishes as the row does.
      expect(bar(count - 1)[1]).toBeCloseTo(1);
    }
  });

  it('keeps bars no more than 45ms apart in a short row', () => {
    const { total, bar } = wave(3);
    expect((bar(1)[0] - bar(0)[0]) * total).toBeCloseTo(45);
  });
});

describe('a progress fill', () => {
  it('grows from nothing to its part the first time it shows', async () => {
    moving();
    await render(<Progress value={1} max={2} spoken="Half" testID="half" />);
    expect(screen.getByTestId('half-fill')).toHaveStyle({ width: '0%' });
    await act(() => jest.advanceTimersByTime(GROW + 50));
    expect(screen.getByTestId('half-fill')).toHaveStyle({ width: '50%' });
  });

  it('is at its part at once with reduced motion', async () => {
    await render(<Progress value={1} max={2} spoken="Half" testID="half" />);
    expect(screen.getByTestId('half-fill')).toHaveStyle({ width: '50%' });
  });
});

describe('the week’s bar', () => {
  const summary: WeekSummary = {
    total: 3,
    spoken: '3 Johns: 2 done, 1 to go',
    parts: [
      { part: 'done', count: 2, label: 'done' },
      { part: 'toGo', count: 1, label: 'to go' },
    ],
  };

  it('grows in from the left the first time it shows', async () => {
    moving();
    await render(<WeekSummaryBar range="30 Nov to 6 Dec" summary={summary} filter={null} />);
    const grows = () => screen.getByTestId('week-bar-grows', { includeHiddenElements: true });
    expect(grows()).toHaveStyle({ transform: [{ scaleX: 0 }] });
    await act(() => jest.advanceTimersByTime(GROW + 50));
    expect(grows()).toHaveStyle({ transform: [{ scaleX: 1 }] });
  });
});

describe('something arriving', () => {
  it('drops a menu in from just above, and raises a message from just below, fading in', async () => {
    moving();
    await render(
      <>
        <Arrive from="above" testID="menu">
          <Text>Menu</Text>
        </Arrive>
        <Arrive from="below" testID="message">
          <Text>Saved</Text>
        </Arrive>
      </>,
    );
    expect(screen.getByTestId('menu')).toHaveStyle({ opacity: 0, transform: [{ translateY: -6 }] });
    expect(screen.getByTestId('message')).toHaveStyle({ opacity: 0, transform: [{ translateY: 16 }] });
    await act(() => jest.advanceTimersByTime(Math.max(DROP, RISE) + 50));
    for (const id of ['menu', 'message']) expect(screen.getByTestId(id)).toHaveStyle({ opacity: 1, transform: [{ translateY: 0 }] });
  });

  it('is simply there with reduced motion', async () => {
    await render(
      <Arrive from="below" testID="message">
        <Text>Saved</Text>
      </Arrive>,
    );
    expect(screen.getByTestId('message')).toHaveStyle({ opacity: 1, transform: [{ translateY: 0 }] });
  });
});
