import { act, render, screen, userEvent } from '@testing-library/react-native';
import { ChevronLeftIcon } from 'lucide-react-native';

import { IconButton } from './icon-button';

// The kitchen board's Back (the board A, 5 Dec): with `hold`, only a press
// held that long counts, so a tap does nothing. Pressed as a finger does
// (userEvent), on a pretend clock.
beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-05T12:00:00Z') }));
afterEach(() => jest.useRealTimers());

const finger = () => userEvent.setup({ advanceTimers: (ms) => jest.advanceTimersByTime(ms) });

describe('a button that must be held', () => {
  it('does nothing on a tap or a short press, and goes when held long enough', async () => {
    const leave = jest.fn();
    await render(<IconButton icon={ChevronLeftIcon} label="Back to House" onPress={leave} hold={2000} testID="back" />);
    const user = finger();
    await user.press(screen.getByTestId('back'));
    await user.longPress(screen.getByTestId('back'), { duration: 1000 });
    expect(leave).not.toHaveBeenCalled();
    await user.longPress(screen.getByTestId('back'), { duration: 2100 });
    await act(() => jest.runOnlyPendingTimers());
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it('goes on a tap without one', async () => {
    const leave = jest.fn();
    await render(<IconButton icon={ChevronLeftIcon} label="Back to House" onPress={leave} testID="back" />);
    await finger().press(screen.getByTestId('back'));
    expect(leave).toHaveBeenCalledTimes(1);
  });
});
