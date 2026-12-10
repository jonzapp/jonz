import { BIN_NIGHT, sampleSplit, SPLIT_WEEKS, splitChores, wordsFor } from '@app/core';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import { authStorage } from '@/api/storage';
import ChoreSplit from '@/app/tools/chore-split';
import { carriedSplit } from '@/split-carry';
import { NOW } from '@/testing/clock';

const words = wordsFor('en', 'housemates');

let mockMembership: { session: object | null; house: object | null } = { session: null, house: null };
jest.mock('@/hooks/use-membership', () => ({ useMembership: () => mockMembership }));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: jest.fn() } }));

const sample = sampleSplit();
/** A person's section in the split, by their name as its heading. */
const shareOf = (id: string) => within(screen.getByTestId(`share-${id}`));
const total = (points: number) => words('door.split.total', { points, weeks: SPLIT_WEEKS });

beforeEach(() => {
  jest.clearAllMocks();
  authStorage?.clear();
  mockMembership = { session: null, house: null };
});

it('opens on an example house, already split, so the page says what it does', async () => {
  await render(<ChoreSplit />);
  expect(screen.getByRole('header', { name: words('door.split.heading') })).toBeOnTheScreen();
  expect(screen.getByText(words('door.split.intro'))).toBeOnTheScreen();
  sample.people.forEach((p, i) => expect(screen.getByLabelText(words('door.split.personLabel', { n: i + 1 }))).toHaveDisplayValue(p.name));
  for (const chore of sample.chores) expect(screen.getByTestId(`chore-${chore.id}`)).toHaveTextContent(chore.name, { exact: false });
  // Each person: their month's points beside their name, and a row a week.
  for (const share of splitChores(sample, words)) {
    expect(shareOf(share.id).getByText(share.name)).toBeOnTheScreen();
    expect(shareOf(share.id).getByText(total(share.total))).toBeOnTheScreen();
    for (let n = 1; n <= SPLIT_WEEKS; n++) expect(shareOf(share.id).getByText(words('door.split.week', { n }))).toBeOnTheScreen();
  }
});

it('follows a renamed person into the split', async () => {
  await render(<ChoreSplit />);
  await fireEvent.changeText(screen.getByLabelText(words('door.split.personLabel', { n: 2 })), 'Priya');
  expect(shareOf('p2').getByText('Priya')).toBeOnTheScreen();
  expect(screen.queryByText('Sam')).not.toBeOnTheScreen();
});

it('adds a person, named by their place until they have a name', async () => {
  await render(<ChoreSplit />);
  await fireEvent.press(screen.getByRole('button', { name: words('door.split.addPerson') }));
  expect(screen.getByLabelText(words('door.split.personLabel', { n: 4 }))).toHaveDisplayValue('');
  expect(shareOf('p4').getByText(words('door.split.personLabel', { n: 4 }))).toBeOnTheScreen();
});

it('says what is missing with fewer than two people, and keeps the last box', async () => {
  await render(<ChoreSplit />);
  await fireEvent.press(screen.getByRole('button', { name: words('door.split.removePerson', { name: 'Alex' }) }));
  await fireEvent.press(screen.getByRole('button', { name: words('door.split.removePerson', { name: 'Sam' }) }));
  expect(screen.getByText(words('door.split.needPeople'))).toBeOnTheScreen();
  expect(screen.queryByTestId('split-result')).not.toBeOnTheScreen();
  // Jo is left, with no way to remove the last box.
  expect(screen.queryByRole('button', { name: words('door.split.removePerson', { name: 'Jo' }) })).not.toBeOnTheScreen();
});

it('adds a chore from its sheet, asking for a name first', async () => {
  await render(<ChoreSplit />);
  await fireEvent.press(screen.getByRole('button', { name: words('door.split.addChore') }));
  const sheet = within(screen.getByTestId('chore-sheet'));
  await fireEvent.press(sheet.getByRole('button', { name: words('door.split.add') }));
  expect(sheet.getByRole('alert')).toHaveTextContent(words('door.split.nameFirst'));

  await fireEvent.changeText(sheet.getByLabelText(words('house.johns.name')), 'Water the plants');
  await fireEvent.press(sheet.getByRole('button', { name: words('door.split.add') }));
  expect(screen.getByTestId('chore-c8')).toHaveTextContent('Water the plants', { exact: false });
  expect(screen.getAllByText(/Water the plants/).length).toBeGreaterThan(1);
});

it('changes a chore from its row, and removes it', async () => {
  await render(<ChoreSplit />);
  await fireEvent.press(screen.getByTestId('chore-c4'));
  const sheet = within(screen.getByTestId('chore-sheet'));
  expect(sheet.getByLabelText(words('house.johns.name'))).toHaveDisplayValue('Bathroom clean');
  await fireEvent.press(sheet.getByTestId('chore-often'));
  await fireEvent.press(screen.getByRole('radio', { name: words('house.johns.every', { weeks: 2 }) }));
  await fireEvent.press(sheet.getByRole('button', { name: words('door.split.done') }));
  expect(screen.getByTestId('chore-c4')).toHaveTextContent(words('house.johns.every', { weeks: 2 }), { exact: false });

  await fireEvent.press(screen.getByTestId('chore-c4'));
  await fireEvent.press(within(screen.getByTestId('chore-sheet')).getByRole('button', { name: words('house.johns.remove') }));
  expect(screen.queryByTestId('chore-c4')).not.toBeOnTheScreen();
  expect(screen.queryByText(/Bathroom clean/)).not.toBeOnTheScreen();
});

it('says what is missing with no chores', async () => {
  await render(<ChoreSplit />);
  for (const chore of sample.chores) {
    await fireEvent.press(screen.getByTestId(`chore-${chore.id}`));
    await fireEvent.press(within(screen.getByTestId('chore-sheet')).getByRole('button', { name: words('house.johns.remove') }));
  }
  expect(screen.getByText(words('door.split.needChores'))).toBeOnTheScreen();
});

it('starts the house through sign-in for someone signed out, carrying the chores', async () => {
  await render(<ChoreSplit />);
  const start = screen.getByRole('button', { name: words('door.split.start') });
  // The page's one amber button.
  expect(start).toHaveStyle({ backgroundColor: BIN_NIGHT.light.hivis });
  await fireEvent.press(start);
  expect(carriedSplit(NOW)).toEqual({ chores: sample.chores, from: 'split' });
  expect(router.push).toHaveBeenCalledWith('/signin?next=%2Fhouse%2Fnew');
});

it('goes straight to naming the house for someone signed in with no house', async () => {
  mockMembership = { session: {}, house: null };
  await render(<ChoreSplit />);
  await fireEvent.press(screen.getByRole('button', { name: words('door.split.start') }));
  expect(router.push).toHaveBeenCalledWith('/house/new');
});

it('takes someone already in a house to their Johns', async () => {
  mockMembership = { session: {}, house: {} };
  await render(<ChoreSplit />);
  expect(screen.queryByRole('button', { name: words('door.split.start') })).not.toBeOnTheScreen();
  expect(screen.getByRole('link', { name: words('door.join.goToJohns') })).toHaveProp('href', '/today');
});
