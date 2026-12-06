import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { onRoomChange, SlidePanel } from '@/components/slide-panel';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { SLIDE } from '@/theme';

beforeEach(() => jest.useFakeTimers({ now: new Date('2026-11-11T12:00:00Z') }));
afterEach(() => {
  jest.useRealTimers();
  jest.mocked(useReduceMotion).mockReturnValue(true);
});

/** The device lets things move (tests otherwise see reduced motion, jest.setup.js). */
const moving = () => jest.mocked(useReduceMotion).mockReturnValue(false);

const panel = (open: boolean, keep = false) => (
  <SlidePanel open={open} width={400} keep={keep} testID="chat">
    <Text>Ask Jonz</Text>
  </SlidePanel>
);
const room = () => screen.getByTestId('chat-room', { includeHiddenElements: true });

describe('a docked panel', () => {
  it('slides in from nothing to its width, taking the room as it comes', async () => {
    moving();
    await render(panel(true));
    expect(room()).toHaveStyle({ width: 0 });
    expect(screen.getByTestId('chat')).toHaveStyle({ width: 400 });
    await act(() => jest.advanceTimersByTime(SLIDE + 50));
    expect(room()).toHaveStyle({ width: 400 });
  });

  it('gives the room back as it slides off, then is put away', async () => {
    moving();
    const { rerender } = await render(panel(true));
    await act(() => jest.advanceTimersByTime(SLIDE + 50));
    await rerender(panel(false));
    expect(screen.getByTestId('chat')).toBeOnTheScreen();
    await act(() => jest.advanceTimersByTime(SLIDE + 50));
    expect(screen.queryByTestId('chat', { includeHiddenElements: true })).toBeNull();
  });

  it('keeps a kept panel drawn but hidden once it has slid off, so what it holds keeps its place', async () => {
    moving();
    const { rerender } = await render(panel(true, true));
    await act(() => jest.advanceTimersByTime(SLIDE + 50));
    await rerender(panel(false, true));
    await act(() => jest.advanceTimersByTime(SLIDE + 50));
    expect(room()).toHaveStyle({ display: 'none', width: 0 });
    expect(screen.getByText('Ask Jonz', { includeHiddenElements: true })).toBeTruthy();
  });

  it('tells the page its room changed once the slide has finished', async () => {
    moving();
    const heard = jest.fn();
    const stop = onRoomChange(heard);
    await render(panel(true));
    expect(heard).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTime(SLIDE + 50));
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
  });

  it('is simply there, or gone, with reduced motion, and tells the page at once', async () => {
    const heard = jest.fn();
    const stop = onRoomChange(heard);
    const { rerender } = await render(panel(true));
    expect(room()).toHaveStyle({ width: 400 });
    expect(heard).toHaveBeenCalledTimes(1);
    await rerender(panel(false));
    expect(screen.queryByTestId('chat', { includeHiddenElements: true })).toBeNull();
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
  });
});
