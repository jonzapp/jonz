import { BIN_NIGHT, rulesText, sampleAgreement, wordsFor } from '@app/core';
import * as Clipboard from 'expo-clipboard';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import { authStorage } from '@/api/storage';
import HouseRulesMaker from '@/app/tools/house-rules';
import { carriedSplit } from '@/split-carry';
import { NOW } from '@/testing/clock';

const words = wordsFor('en', 'housemates');

let mockMembership: { session: object | null; house: object | null } = { session: null, house: null };
jest.mock('@/hooks/use-membership', () => ({ useMembership: () => mockMembership }));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

const sample = sampleAgreement();
/** The written rules, as the page shows them. */
const rules = () => within(screen.getByTestId('rules-doc'));

/** Pick `option` in the Select named `testID`. */
async function pick(testID: string, option: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await fireEvent.press(screen.getByRole('radio', { name: option }));
}

beforeEach(() => {
  jest.clearAllMocks();
  authStorage?.clear();
  mockMembership = { session: null, house: null };
});

it('opens on an example house with its rules already written, so the page says what it does', async () => {
  await render(<HouseRulesMaker />);
  expect(screen.getByRole('header', { name: words('door.rules.heading') })).toBeOnTheScreen();
  expect(screen.getByText(words('door.rules.intro'))).toBeOnTheScreen();
  sample.people.forEach((p, i) => expect(screen.getByLabelText(words('door.split.personLabel', { n: i + 1 }))).toHaveDisplayValue(p.name));
  for (const chore of sample.chores) expect(screen.getByTestId(`chore-${chore.id}`)).toBeOnTheScreen();
  expect(rules().getByText('Agreed by Alex, Sam and Jo.')).toBeOnTheScreen();
  expect(rules().getByText('A guest can stay up to 2 nights a week.')).toBeOnTheScreen();
  expect(rules().getByText('Rent and bills are split equally.')).toBeOnTheScreen();
  expect(rules().getByText('Sunday to Thursday nights: quiet from 23:00 to 07:00.')).toBeOnTheScreen();
  expect(rules().getByText('Kitchen deep clean, every 2 weeks')).toBeOnTheScreen();
});

it('rewrites the rules as each choice changes', async () => {
  await render(<HouseRulesMaker />);
  // A choice with a line under it is named with that line too.
  await pick('bill-split', `${words('door.rules.billSplit.room')}, ${words('door.rules.billSplitMeta.room')}`);
  await pick('supplies', words('door.rules.supplies.turns'));
  await pick('quiet-weekend', words('door.rules.quietOff'));
  expect(rules().getByText('Rent and bills are split by room size: a bigger room pays more.')).toBeOnTheScreen();
  expect(rules().getByText('Everyone takes turns buying house supplies, like cleaning things and toilet roll.')).toBeOnTheScreen();
  expect(rules().getByText('Friday and Saturday nights: no quiet hours.')).toBeOnTheScreen();
  expect(rules().queryByText('Rent and bills are split equally.')).not.toBeOnTheScreen();
});

it('stops asking when to tell everyone once guests need everyone asking first', async () => {
  await render(<HouseRulesMaker />);
  await pick('guest-nights', words('door.rules.guestNight.ask'));
  expect(screen.queryByTestId('guest-tell')).not.toBeOnTheScreen();
  expect(rules().getByText('Ask everyone before a guest stays the night.')).toBeOnTheScreen();
  expect(rules().queryByText('Tell everyone the same day.')).not.toBeOnTheScreen();
});

it('follows who lives here and the house’s own rules into the rules', async () => {
  await render(<HouseRulesMaker />);
  await fireEvent.changeText(screen.getByLabelText(words('door.split.personLabel', { n: 2 })), 'Priya');
  await fireEvent.changeText(screen.getByLabelText(words('door.rules.extraLabel')), 'Label your food\nNo shoes upstairs');
  expect(rules().getByText('Agreed by Alex, Priya and Jo.')).toBeOnTheScreen();
  expect(rules().getByText(words('door.rules.extra'))).toBeOnTheScreen();
  expect(rules().getByText('No shoes upstairs')).toBeOnTheScreen();
});

it('leaves chores out of the rules once there are none', async () => {
  await render(<HouseRulesMaker />);
  for (const chore of sample.chores) {
    await fireEvent.press(screen.getByTestId(`chore-${chore.id}`));
    await fireEvent.press(within(screen.getByTestId('chore-sheet')).getByRole('button', { name: words('house.johns.remove') }));
  }
  expect(rules().queryByText(words('door.rules.doc.choresHow'))).not.toBeOnTheScreen();
  expect(rules().getByText(words('door.rules.guests'))).toBeOnTheScreen();
});

it('copies the rules as plain words for the group chat, and says so', async () => {
  await render(<HouseRulesMaker />);
  await fireEvent.press(screen.getByRole('button', { name: words('door.rules.copy') }));
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith(rulesText(sample, words));
  expect(screen.getByRole('button', { name: words('door.rules.copied') })).toBeOnTheScreen();
});

it('starts the house through sign-in, carrying the chores as the house rules’', async () => {
  await render(<HouseRulesMaker />);
  expect(screen.getByText(words('door.rules.startBody'))).toBeOnTheScreen();
  const start = screen.getByRole('button', { name: words('door.split.start') });
  // The page's one amber button: Copy the rules is outlined.
  expect(start).toHaveStyle({ backgroundColor: BIN_NIGHT.light.hivis });
  expect(screen.getByRole('button', { name: words('door.rules.copy') })).not.toHaveStyle({ backgroundColor: BIN_NIGHT.light.hivis });
  await fireEvent.press(start);
  expect(carriedSplit(NOW)).toEqual({ chores: sample.chores, from: 'rules' });
  expect(router.push).toHaveBeenCalledWith('/signin?next=%2Fhouse%2Fnew');
});

it('takes someone already in a house to their Johns', async () => {
  mockMembership = { session: {}, house: {} };
  await render(<HouseRulesMaker />);
  expect(screen.queryByRole('button', { name: words('door.split.start') })).not.toBeOnTheScreen();
  expect(screen.getByRole('link', { name: words('door.join.goToJohns') })).toHaveProp('href', '/today');
});
