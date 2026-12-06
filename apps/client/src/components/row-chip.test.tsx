import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { Row } from './row';
import { Chip } from './status-mark';

// A trailing chip leaves the words at least WORDS_MIN (152) beside it; any
// thinner (a small phone, a thin column) and it moves under them, back once
// there's room (the screen review's item 14, 5 Dec).
const layout = (width: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width, height: 40 } } });

describe("a row's trailing chip", () => {
  it('moves under the words when they would be too thin beside it, and back when there is room', async () => {
    await render(<Row title="Clean the bathroom sink and the mirror" meta="Due Thursday 9pm" trailing={<Chip label="Due soon" testID="chip" />} />);
    expect(screen.queryByTestId('row-chip-under')).toBeNull();
    // The chip says how wide it is where it sits; then the words say they're thinner than 152.
    await fireEvent(screen.getByTestId('chip'), 'layout', layout(84));
    await fireEvent(screen.getByText('Clean the bathroom sink and the mirror'), 'layout', layout(120));
    expect(within(screen.getByTestId('row-chip-under')).getByTestId('chip')).toBeOnTheScreen();
    expect(screen.getAllByTestId('chip')).toHaveLength(1);
    // A wider window: the words' whole width less the chip leaves 152, so it goes back beside them.
    await fireEvent(screen.getByText('Clean the bathroom sink and the mirror'), 'layout', layout(300));
    expect(screen.queryByTestId('row-chip-under')).toBeNull();
    expect(screen.getByTestId('chip')).toBeOnTheScreen();
  });

  it('never moves a value', async () => {
    await render(<Row title="Bins" trailing="£2.50" />);
    await fireEvent(screen.getByText('Bins'), 'layout', layout(100));
    expect(screen.queryByTestId('row-chip-under')).toBeNull();
    expect(screen.getByText('£2.50')).toBeOnTheScreen();
  });
});
