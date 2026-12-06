import { act, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { RailFrame } from '@/components/shell/rail';
import { onRoomChange } from '@/components/slide-panel';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { RAIL, RAIL_SLIM, SLIDE } from '@/theme';

beforeEach(() => jest.useFakeTimers({ now: new Date('2026-11-11T12:00:00Z') }));
afterEach(() => {
  jest.useRealTimers();
  jest.mocked(useReduceMotion).mockReturnValue(true);
});

/** The device lets things move (tests otherwise see reduced motion, jest.setup.js). */
const moving = () => jest.mocked(useReduceMotion).mockReturnValue(false);

const rail = (folded: boolean) => (
  <RailFrame folded={folded} testID="rail">
    <Text>Places</Text>
  </RailFrame>
);
const look = () => StyleSheet.flatten(screen.getByTestId('rail').props.style);

describe('the side bar folding', () => {
  it('is drawn at its width from the start, open or folded, without sliding', async () => {
    moving();
    await render(rail(true));
    expect(look()).toMatchObject({ width: RAIL_SLIM });
  });

  it('slides its edge in over SLIDE, cutting off what it holds only while it moves, then tells the page', async () => {
    moving();
    const heard = jest.fn();
    const stop = onRoomChange(heard);
    const { rerender } = await render(rail(false));
    expect(look()).toMatchObject({ width: RAIL });
    await rerender(rail(true));
    expect(look()).toMatchObject({ overflow: 'hidden' });
    await act(() => jest.advanceTimersByTime(SLIDE / 2));
    const { width } = look() as { width: number };
    expect(width).toBeLessThan(RAIL);
    expect(width).toBeGreaterThan(RAIL_SLIM);
    expect(heard).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTime(SLIDE));
    expect(look()).toMatchObject({ width: RAIL_SLIM });
    // Still, so an icon's tooltip can run out past its edge over the page.
    expect(look().overflow).toBeUndefined();
    expect(heard).toHaveBeenCalled();
    stop();
  });

  it('is simply the new width with reduced motion, and the page hears at once', async () => {
    const heard = jest.fn();
    const stop = onRoomChange(heard);
    const { rerender } = await render(rail(false));
    heard.mockClear();
    await rerender(rail(true));
    expect(look()).toMatchObject({ width: RAIL_SLIM });
    expect(heard).toHaveBeenCalled();
    stop();
  });
});
