import { addDaysTo, dateRange, dayName, localDate, wordsFor } from '@app/core';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import { Linking } from 'react-native';

import { loadHouse } from '@/api/board';
import { catchUp } from '@/api/house';
import { makeMoveOutRecord, setMovingOut } from '@/api/moving';
import MovingScreen from '@/app/(house)/you/moving';
import { RECORD_OFFER_MS } from '@/components/house-page/move-out-section';
import { snapshot } from '@/testing/house';
import { renderPages, untilRead } from '@/testing/pages';
import { NOW, phoneIn } from '@/testing/clock';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn() }));
jest.mock('@/api/moving', () => ({ setMovingOut: jest.fn(), makeMoveOutRecord: jest.fn() }));
jest.mock('@/api/supabase', () => ({ supabase: {} }));
jest.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ session: { user: { id: 'priya' } }, house: { id: 'h1', name: 'Flat 3' } }),
}));

const today = localDate(new Date(NOW), 'Europe/London');
const tomorrow = addDaysTo(today, 1);
const nextDay = addDaysTo(today, 2);

function movingOn(on: string | null, { pass = true } = {}) {
  const base = snapshot();
  return snapshot({
    members: base.members.map((m) => (m.userId === 'priya' ? { ...m, movingOutOn: on } : m)),
    // A free month that ended long ago: no Pass.
    house: pass ? base.house : { ...base.house, pass: { ...base.house.pass, plan: 'trial', until: new Date('2026-01-01T00:00:00Z') } },
  });
}

async function open() {
  await renderPages({ 'you/moving': MovingScreen }, '/you/moving');
  await untilRead(words);
}

beforeEach(() => {
  jest.clearAllMocks();
  (loadHouse as jest.Mock).mockResolvedValue(movingOn(null));
  (catchUp as jest.Mock).mockResolvedValue(false);
  (setMovingOut as jest.Mock).mockResolvedValue(undefined);
  (makeMoveOutRecord as jest.Mock).mockResolvedValue({ url: 'https://jonz.app/files/see/move-out-records/priya/r1.pdf?token=t', photos: 12, johns: 40 });
});

it('sits under a title bar with the way back to You', async () => {
  await open();
  const bar = within(screen.getByTestId('title-bar'));
  expect(bar.getByRole('header', { name: words('common.title.moving') })).toBeOnTheScreen();
  expect(bar.getByRole('button', { name: words('common.shell.backTo', { place: words('common.section.you') }) })).toBeOnTheScreen();
  expect(screen.getByText(words('house.moving.intro'))).toBeOnTheScreen();
  expect(screen.getByText(words('house.moving.afterward'))).toBeOnTheScreen();
});

it("says nothing about house time while this phone keeps the house's clock", async () => {
  await open();
  expect(screen.queryByTestId('house-time-note')).toBeNull();
});

it("says the day is the house's when this phone keeps another clock", async () => {
  phoneIn('America/Regina');
  try {
    await open();
    expect(screen.getByTestId('house-time-note')).toHaveTextContent(/^In house time: London, \d+(\.5)? hours ahead of you\.$/);
  } finally {
    phoneIn('Europe/London');
  }
});

it('saves the one day you tap, whichever you tapped last', async () => {
  await open();
  // Pale, and saying why, until a day is picked.
  expect(screen.getByTestId('moving-save')).toBeDisabled();
  expect(screen.getByTestId('moving-save')).toHaveTextContent(words('house.moving.pickFirst'));
  await fireEvent.press(screen.getByRole('button', { name: dayName(tomorrow, words) }));
  await fireEvent.press(screen.getByRole('button', { name: dayName(nextDay, words) }));
  const save = screen.getByRole('button', { name: words('house.moving.save', { day: dateRange(nextDay, nextDay, words) }) });
  await fireEvent.press(save);
  expect(setMovingOut).toHaveBeenCalledWith(nextDay);
});

it('says the date once set, and lets you stay after all', async () => {
  (loadHouse as jest.Mock).mockResolvedValue(movingOn(tomorrow));
  await open();
  expect(screen.getByTestId('moving-saved')).toHaveTextContent(words('house.moving.saved', { day: dateRange(tomorrow, tomorrow, words) }));
  // The same day again is nothing to save.
  expect(screen.getByTestId('moving-save')).toBeDisabled();
  await fireEvent.press(screen.getByRole('button', { name: words('house.moving.staying') }));
  expect(setMovingOut).toHaveBeenCalledWith(null);
});

it("says so when the database refuses", async () => {
  (setMovingOut as jest.Mock).mockRejectedValue(new Error('Your moving-out day can be today at the earliest.'));
  await open();
  await fireEvent.press(screen.getByRole('button', { name: dayName(tomorrow, words) }));
  await fireEvent.press(screen.getByTestId('moving-save'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Your moving-out day can be today at the earliest.');
});

describe('the move-out record', () => {
  const RECORD = 'https://jonz.app/files/see/move-out-records/priya/r1.pdf?token=t';

  it("isn't offered until you've said the day you move out", async () => {
    await open();
    expect(screen.queryByTestId('move-out')).toBeNull();
    expect(screen.queryByTestId('move-out-locked')).toBeNull();
  });

  it('makes the PDF on one tap and opens it on the next, saying what it holds', async () => {
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    (loadHouse as jest.Mock).mockResolvedValue(movingOn(tomorrow));
    await open();
    const section = within(screen.getByTestId('move-out'));
    expect(section.getByText(words('house.moveOut.about'))).toBeOnTheScreen();
    await fireEvent.press(section.getByRole('button', { name: words('house.moveOut.make') }));
    expect(makeMoveOutRecord).toHaveBeenCalledWith('h1');
    expect(await screen.findByTestId('move-out-ready')).toHaveTextContent(words('house.moveOut.ready', { photos: 12 }));
    // The browser opens it from a tap of its own, never after a wait.
    expect(Linking.openURL).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: words('house.moveOut.open') }));
    expect(Linking.openURL).toHaveBeenCalledWith(RECORD);
  });

  it('offers to make it again before its link runs out', async () => {
    jest.useFakeTimers({ now: NOW, advanceTimers: true });
    try {
      (loadHouse as jest.Mock).mockResolvedValue(movingOn(tomorrow));
      await open();
      await fireEvent.press(screen.getByTestId('move-out-make'));
      expect(await screen.findByTestId('move-out-open')).toBeOnTheScreen();
      await act(async () => {
        jest.advanceTimersByTime(RECORD_OFFER_MS);
      });
      expect(screen.queryByTestId('move-out-open')).toBeNull();
      expect(screen.getByTestId('move-out-make')).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it("says so when it can't be made", async () => {
    (makeMoveOutRecord as jest.Mock).mockRejectedValue(new Error('Something went wrong on our side.'));
    (loadHouse as jest.Mock).mockResolvedValue(movingOn(tomorrow));
    await open();
    await fireEvent.press(screen.getByTestId('move-out-make'));
    expect(await within(screen.getByTestId('move-out')).findByRole('alert')).toHaveTextContent('Something went wrong on our side.');
    expect(screen.getByTestId('move-out-make')).toBeOnTheScreen();
  });

  it("is the Pass's locked row in a house without the Pass, leading to the Pass page", async () => {
    (loadHouse as jest.Mock).mockResolvedValue(movingOn(tomorrow, { pass: false }));
    await open();
    expect(screen.queryByTestId('move-out')).toBeNull();
    const locked = within(screen.getByTestId('move-out-locked'));
    expect(locked.getByText(words('house.pass.locked', { feature: words('house.moveOut.feature') }))).toBeOnTheScreen();
    expect(makeMoveOutRecord).not.toHaveBeenCalled();
  });
});
