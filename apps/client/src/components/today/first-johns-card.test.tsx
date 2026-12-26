import { NO_PREFS, wordsFor, type FirstJohns, type MyPrefs, type TourId } from '@app/core';
import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { reminderSupport, remindersOn, turnRemindersOn } from '@/api/push';
import { useTour } from '@/components/tour/tour-context';

import { FirstJohnsCard } from './first-johns-card';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/push', () => ({ appleDevice: () => 'iPhone', reminderSupport: jest.fn(), remindersOn: jest.fn(), turnRemindersOn: jest.fn() }));
jest.mock('@/components/tour/tour-context', () => ({ useTour: jest.fn() }));
jest.mock('@/hooks/use-membership', () => ({ useMembership: () => ({ session: { user: { id: 'ava' } } }) }));
jest.mock('@/hooks/use-shown-zone', () => ({ useShownZone: () => 'America/Chicago' }));

const NEXT_DEAL: FirstJohns = { kind: 'clear', until: new Date('2026-12-28T06:00:00Z'), nothingYours: true };
const start = jest.fn();

/** The tours someone has finished or skipped. */
const toured = (seen: TourId[]) => (useTour as jest.Mock).mockReturnValue({ running: false, start, saved: { seen, offerDone: false } });

const show = (prefs: MyPrefs = NO_PREFS) => render(<FirstJohnsCard state={NEXT_DEAL} userId="ava" prefs={prefs} />);

/** Whether a step's box is ticked. */
const ticked = (testID: string) => within(screen.getByTestId(testID)).queryByLabelText(words('today.nextUp.stateLabel.done')) !== null;

beforeEach(() => {
  jest.clearAllMocks();
  (reminderSupport as jest.Mock).mockReturnValue('ready');
  (remindersOn as jest.Mock).mockResolvedValue(false);
  (turnRemindersOn as jest.Mock).mockResolvedValue('on');
  toured([]);
});

// Someone new's Today before their first Johns (the review by the app's goals, 26 Dec).
describe('Your first Johns', () => {
  it('says the day they come and three things to do until then', async () => {
    await show();
    expect(await screen.findByText('Your first Johns come Mon 28 Dec')).toBeOnTheScreen();
    expect(screen.getByText(words('today.first.left', { left: 3 }))).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('first-look'));
    expect(start).toHaveBeenCalledWith('today');
    expect(screen.getByTestId('first-prefs')).toHaveTextContent(words('today.first.prefsMeta'), { exact: false });
  });

  it('ticks each once it is done, and says so once they all are', async () => {
    toured(['today']);
    await show({ ...NO_PREFS, days: [2] });
    expect(await screen.findByText(words('today.first.left', { left: 1 }))).toBeOnTheScreen();
    expect([ticked('first-look'), ticked('first-prefs'), ticked('setup-reminders')]).toEqual([true, true, false]);
    await fireEvent.press(screen.getByTestId('setup-reminders'));
    expect(turnRemindersOn).toHaveBeenCalledWith('ava');
    expect(await screen.findByText(words('today.first.left', { left: 0 }))).toBeOnTheScreen();
    expect(ticked('setup-reminders')).toBe(true);
  });

  it("opens the home screen's steps in an iPhone's browser", async () => {
    (reminderSupport as jest.Mock).mockReturnValue('homeScreen');
    await show();
    await fireEvent.press(await screen.findByTestId('setup-reminders'));
    expect(within(await screen.findByTestId('home-screen-sheet')).getByText(words('house.reminders.homeAdd'))).toBeOnTheScreen();
  });

  it.each(['none', 'unsupported'])("leaves reminders out where there's nothing to do about them (%s)", async (support) => {
    (reminderSupport as jest.Mock).mockReturnValue(support);
    await show();
    expect(await screen.findByText(words('today.first.left', { left: 2 }))).toBeOnTheScreen();
    expect(screen.queryByTestId('setup-reminders')).toBeNull();
  });
});
