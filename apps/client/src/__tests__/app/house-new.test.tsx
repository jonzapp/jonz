import { BIN_NIGHT, sampleSplit, wordsFor } from '@app/core';
import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { keepSplit } from '@/api/draft';
import { createHouse } from '@/api/house';
import { startHouseFrom } from '@/api/moving';
import { authStorage } from '@/api/storage';
import NewHouse from '@/app/house/new';
import { carriedSplit, carrySplit } from '@/split-carry';
import { NOW } from '@/testing/clock';

const words = wordsFor('en', 'housemates');

const mockRefresh = jest.fn();
jest.mock('@/api/house', () => ({ createHouse: jest.fn() }));
jest.mock('@/api/moving', () => ({ startHouseFrom: jest.fn() }));
jest.mock('@/api/draft', () => ({ keepSplit: jest.fn() }));
let mockSource: { ref?: string; referrer?: string; landing?: string } | undefined;
jest.mock('@/api/first-touch', () => ({ visitSource: () => mockSource }));
let mockMoving: { fromHouse: string; houseName: string; johns: number } | null = null;
let mockFrom: string | undefined;
let mockKind: string | undefined;
jest.mock('@/hooks/use-moving-on', () => ({ useMovingOn: () => ({ data: mockMoving }) }));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), useLocalSearchParams: () => ({ from: mockFrom, kind: mockKind }) }));
jest.mock('@/hooks/use-membership', () => ({ useMembership: () => ({ refresh: mockRefresh }) }));
jest.mock('@/locale', () => ({ deviceTimeZone: () => 'America/St_Johns', deviceCurrency: () => 'CAD' }));

const create = createHouse as jest.Mock;
/** The defaults line as it's drawn: its parts between middle dots, as every Meta line's are. */
const line = (...parts: string[]) => parts.join(', ');

beforeEach(() => {
  jest.clearAllMocks();
  authStorage?.clear();
  mockMoving = null;
  mockFrom = undefined;
  mockKind = undefined;
  mockSource = undefined;
});

const kindName = (kind: 'family' | 'housemates') => `${words(`house.family.kinds.${kind}` as const)}, ${words(`house.family.kindBody.${kind}` as const)}`;

/** A money card's name, as a screen reader says it: its title, then what it means. */
const moneyName = (yes: boolean, sign = '$') =>
  yes
    ? `${words('door.newHouse.money.yes')}, ${sign}20 a month each. A late John costs ${sign}1 and a missed one ${sign}3, split among everyone else.`
    : `${words('door.newHouse.money.no')}, ${words('door.newHouse.money.noBody')}`;

it('asks for the name and whether the house plays for money, with the rest in a line', async () => {
  await render(<NewHouse />);
  expect(screen.getByRole('header', { name: words('door.newHouse.heading') })).toBeOnTheScreen();
  expect(screen.getByLabelText(words('door.welcome.name'))).toBeOnTheScreen();
  expect(screen.getByPlaceholderText(words('door.newHouse.namePlaceholder'))).toBeOnTheScreen();
  // The phone's currency (by its code) and time zone, and Monday: two lines where one can't hold them, so the zone is never cut off.
  const defaults = screen.getByTestId('house-defaults');
  expect(defaults).toHaveTextContent(line('CAD', 'weeks start Monday', 'St Johns, Canada'));
  expect(defaults).toHaveProp('numberOfLines', 2);
  expect(screen.getByTestId('change-defaults')).toHaveTextContent(words('door.welcome.change'), { exact: false });
  // Who lives here: Housemates or Family, housemates picked.
  expect(screen.getByText(words('house.family.whoLivesHere'))).toBeOnTheScreen();
  expect(screen.getByRole('radio', { name: kindName('housemates') })).toBeChecked();
  // Play for money?: its own yes or no, the stake and fines in the currency's sign, yes picked.
  expect(screen.getByText(words('door.newHouse.moneyLabel'))).toBeOnTheScreen();
  expect(screen.getByRole('radio', { name: moneyName(true) })).toBeChecked();
  expect(screen.getByRole('radio', { name: moneyName(false) })).not.toBeChecked();
  // Create is never pale: pressed with no name, it says what's missing.
  const submit = screen.getByRole('button', { name: words('door.welcome.submit') });
  expect(submit).toBeEnabled();
  expect(submit).toHaveStyle({ backgroundColor: BIN_NIGHT.light.hivis });
});

it('says to name the house first, rather than starting one with no name', async () => {
  await render(<NewHouse />);
  await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), '   ');
  await fireEvent.press(screen.getByRole('button', { name: words('door.welcome.submit') }));
  expect(screen.getByRole('alert')).toHaveTextContent(words('door.newHouse.nameFirst'));
  expect(create).not.toHaveBeenCalled();
});

it('starts a house that keeps score in points alone', async () => {
  create.mockResolvedValue('h1');
  await render(<NewHouse />);
  await fireEvent.press(screen.getByRole('radio', { name: moneyName(false) }));
  expect(screen.getByRole('radio', { name: moneyName(false) })).toBeChecked();
  await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), 'Flat 3');
  await fireEvent.press(screen.getByRole('button', { name: words('door.welcome.submit') }));
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Flat 3', money: false }));
});

it('starts the house with the defaults, then reads the house again', async () => {
  create.mockResolvedValue('h1');
  await render(<NewHouse />);
  await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), 'Flat 3');
  await fireEvent.press(screen.getByRole('button', { name: words('door.welcome.submit') }));
  expect(create).toHaveBeenCalledWith({ name: 'Flat 3', timezone: 'America/St_Johns', currency: 'CAD', weekStarts: 1, kind: 'housemates', money: true });
  expect(mockRefresh).toHaveBeenCalled();
});

it('asks how you found Jonz, if you like, and sends it with where this visit came from', async () => {
  create.mockResolvedValue('h1');
  mockSource = { ref: 'reddit', referrer: 'reddit.com', landing: '/' };
  await render(<NewHouse />);
  // A Select, nothing picked: its box says Choose one, and under it that it's optional.
  expect(screen.getByRole('button', { name: `${words('door.newHouse.foundLabel')}, ${words('door.newHouse.foundPick')}` })).toBeOnTheScreen();
  expect(screen.getByText(words('door.newHouse.foundHint'))).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId('house-found'));
  // Nothing in the list is ticked until something is picked.
  for (const radio of within(screen.getByTestId('house-found-choices')).getAllByRole('radio')) expect(radio).not.toBeChecked();
  await fireEvent.press(screen.getByRole('radio', { name: words('door.newHouse.found.reddit') }));
  expect(screen.getByRole('button', { name: `${words('door.newHouse.foundLabel')}, ${words('door.newHouse.found.reddit')}` })).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), 'Flat 3');
  await fireEvent.press(screen.getByRole('button', { name: words('door.welcome.submit') }));
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Flat 3', source: mockSource, foundBy: 'reddit' }));
});

it('starts the house without an answer when none is picked', async () => {
  create.mockResolvedValue('h1');
  await render(<NewHouse />);
  await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), 'Flat 3');
  await fireEvent.press(screen.getByRole('button', { name: words('door.welcome.submit') }));
  expect(create).toHaveBeenCalledWith(expect.not.objectContaining({ foundBy: expect.anything() }));
});

it('keeps no answer for Rather not say, and says it in the box', async () => {
  create.mockResolvedValue('h1');
  await render(<NewHouse />);
  await fireEvent.press(screen.getByTestId('house-found'));
  await fireEvent.press(screen.getByRole('radio', { name: words('door.newHouse.found.none') }));
  expect(screen.getByRole('button', { name: `${words('door.newHouse.foundLabel')}, ${words('door.newHouse.found.none')}` })).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), 'Flat 3');
  await fireEvent.press(screen.getByRole('button', { name: words('door.welcome.submit') }));
  expect(create).toHaveBeenCalledWith(expect.not.objectContaining({ foundBy: expect.anything() }));
});

it('opens the currency and the first day under Change, and the line follows them', async () => {
  create.mockResolvedValue('h1');
  await render(<NewHouse />);
  const change = screen.getByTestId('change-defaults');
  expect(change).toBeCollapsed();
  expect(change).toHaveAccessibleName(`${words('door.welcome.change')}: CAD, weeks start Monday, St Johns, Canada`);
  await fireEvent.press(change);
  // The same control, now open, says Done.
  expect(screen.getByTestId('change-defaults')).toBeExpanded();
  expect(screen.getByTestId('change-defaults')).toHaveTextContent(words('door.welcome.done'), { exact: false });
  // Each is a Select: a box showing what's chosen, its list floating under it.
  expect(screen.getByRole('button', { name: `${words('door.newHouse.currency')}, CAD` })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: `${words('door.newHouse.weekStarts')}, Monday` })).toBeOnTheScreen();
  expect(screen.getByText(words('door.welcome.zoneNote', { zone: 'St Johns, Canada' }))).toBeOnTheScreen();

  await fireEvent.press(screen.getByTestId('house-currency'));
  expect(screen.getByRole('radio', { name: 'CAD' })).toBeChecked();
  await fireEvent.press(screen.getByRole('radio', { name: 'EUR' }));
  expect(screen.queryByRole('radio', { name: 'CAD' })).not.toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId('house-week-starts'));
  expect(screen.getByRole('radio', { name: 'Monday' })).toBeChecked();
  await fireEvent.press(screen.getByRole('radio', { name: 'Sunday' }));
  expect(screen.getByRole('button', { name: `${words('door.newHouse.weekStarts')}, Sunday` })).toBeOnTheScreen();
  expect(screen.getByTestId('house-defaults')).toHaveTextContent(
    line('EUR', 'weeks start Sunday', 'St Johns, Canada'),
  );
  // The money card follows the currency.
  expect(screen.getByRole('radio', { name: moneyName(true, '€') })).toBeChecked();

  // Done folds them away again, keeping what was chosen.
  await fireEvent.press(screen.getByTestId('change-defaults'));
  expect(screen.getByTestId('change-defaults')).toBeCollapsed();
  expect(screen.queryByTestId('house-currency')).not.toBeOnTheScreen();

  await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), 'Flat 3');
  await fireEvent.press(screen.getByRole('button', { name: words('door.welcome.submit') }));
  expect(create).toHaveBeenCalledWith({ name: 'Flat 3', timezone: 'America/St_Johns', currency: 'EUR', weekStarts: 7, kind: 'housemates', money: true });
});

it('says what the database refused, and lets you try again', async () => {
  create.mockRejectedValue(new Error("You’re already in a house. Leave it first to join another."));
  await render(<NewHouse />);
  await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), 'Flat 3');
  await fireEvent.press(screen.getByRole('button', { name: words('door.welcome.submit') }));
  expect(screen.getByRole('alert')).toHaveTextContent("You’re already in a house. Leave it first to join another.");
  expect(screen.getByRole('button', { name: words('door.welcome.submit') })).toBeEnabled();
  expect(mockRefresh).not.toHaveBeenCalled();
});

it('offers the way in for someone with an invite', async () => {
  await render(<NewHouse />);
  expect(screen.getByRole('link', { name: words('door.welcome.invite') })).toHaveProp('href', '/welcome');
});

describe('a family', () => {
  /** A kind's choice says what it means as well as its name. */
  beforeEach(() => {
    mockKind = 'family';
  });

  it('asks who lives here, with Family picked from the front door, and starts a family', async () => {
    create.mockResolvedValue('h1');
    await render(<NewHouse />);
    expect(screen.getByRole('header', { name: words('house.family.newHeading') })).toBeOnTheScreen();
    expect(screen.getByText(words('house.family.whoLivesHere'))).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: kindName('family') })).toBeChecked();
    // A family has no stake: the line starts with pocket money, and nobody's asked to play for money.
    expect(screen.getByTestId('house-defaults')).toHaveTextContent(
      line('Pocket money up to CAD 10 a month each', 'weeks start Monday', 'St Johns, Canada'),
    );
    expect(screen.queryByTestId('house-money')).not.toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), 'The Parks');
    await fireEvent.press(screen.getByRole('button', { name: words('house.family.submit') }));
    expect(create).toHaveBeenCalledWith({ name: 'The Parks', timezone: 'America/St_Johns', currency: 'CAD', weekStarts: 1, kind: 'family' });
  });

  it('can be changed back to housemates before it starts', async () => {
    create.mockResolvedValue('h1');
    await render(<NewHouse />);
    await fireEvent.press(screen.getByRole('radio', { name: kindName('housemates') }));
    expect(screen.getByRole('header', { name: words('door.newHouse.heading') })).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), 'Flat 3');
    await fireEvent.press(screen.getByRole('button', { name: words('door.welcome.submit') }));
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'housemates' }));
  });

  it('is asked of everyone, now families are open', async () => {
    mockKind = undefined;
    await render(<NewHouse />);
    expect(screen.getByText(words('house.family.whoLivesHere'))).toBeOnTheScreen();
  });
});

describe('from the Moving on screen', () => {
  beforeEach(() => {
    mockMoving = { fromHouse: 'h0', houseName: 'Flat 3', johns: 6 };
    mockFrom = 'h0';
  });

  it('is your new place, with the old list coming too', async () => {
    (startHouseFrom as jest.Mock).mockResolvedValue('h2');
    await render(<NewHouse />);
    expect(screen.getByRole('header', { name: words('house.moving.newHeading') })).toBeOnTheScreen();
    expect(screen.getByText(words('house.moving.newIntro', { house: 'Flat 3', johns: 6 }))).toBeOnTheScreen();
    // The old house's rules come too, money and all, so there's nothing to ask; nor how they found Jonz.
    expect(screen.queryByTestId('house-money')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('house-found')).not.toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), 'New flat');
    await fireEvent.press(screen.getByRole('button', { name: words('door.welcome.submit') }));
    expect(startHouseFrom).toHaveBeenCalledWith('h0', { name: 'New flat', timezone: 'America/St_Johns', currency: 'CAD', weekStarts: 1 });
    expect(create).not.toHaveBeenCalled();
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('is a plain new house for any other link, or an empty old list', async () => {
    mockFrom = 'someone-else';
    await render(<NewHouse />);
    expect(screen.getByRole('header', { name: words('door.newHouse.heading') })).toBeOnTheScreen();
    mockFrom = 'h0';
    mockMoving = { fromHouse: 'h0', houseName: 'Flat 3', johns: 0 };
    await render(<NewHouse />);
    expect(screen.getByRole('header', { name: words('door.newHouse.heading') })).toBeOnTheScreen();
  });
});

describe('from the chore split', () => {
  const chores = sampleSplit().chores;
  const keep = keepSplit as jest.Mock;

  beforeEach(() => {
    carrySplit(chores, NOW, 'split');
    create.mockResolvedValue('h1');
  });

  it('says the chores come with it, and keeps them as the new house’s Johns', async () => {
    keep.mockResolvedValue(chores.length);
    await render(<NewHouse />);
    expect(screen.getByText(words('door.newHouse.fromSplit', { n: chores.length }))).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), 'Flat 3');
    await fireEvent.press(screen.getByRole('button', { name: words('door.welcome.submit') }));
    expect(keep).toHaveBeenCalledWith({ houseId: 'h1', timezone: 'America/St_Johns', currency: 'CAD', weekStarts: 1, now: NOW }, chores, expect.any(Function));
    expect(carriedSplit(NOW)).toBeNull();
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('leaves them out when asked', async () => {
    await render(<NewHouse />);
    await fireEvent.press(screen.getByRole('button', { name: words('door.newHouse.leaveSplit') }));
    expect(screen.queryByTestId('house-from-split')).not.toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), 'Flat 3');
    await fireEvent.press(screen.getByRole('button', { name: words('door.welcome.submit') }));
    expect(keep).not.toHaveBeenCalled();
    expect(carriedSplit(NOW)).toBeNull();
  });

  it('goes into the house even if the chores couldn’t be added, where the John list takes them by hand', async () => {
    keep.mockRejectedValue(new Error('No connection.'));
    await render(<NewHouse />);
    await fireEvent.changeText(screen.getByLabelText(words('door.welcome.name')), 'Flat 3');
    await fireEvent.press(screen.getByRole('button', { name: words('door.welcome.submit') }));
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('waits while a move brings the old house’s list', async () => {
    mockMoving = { fromHouse: 'h0', houseName: 'Flat 3', johns: 6 };
    mockFrom = 'h0';
    await render(<NewHouse />);
    expect(screen.queryByTestId('house-from-split')).not.toBeOnTheScreen();
  });

  it('says they come from the house rules when the house rules maker sent them', async () => {
    carrySplit(chores, NOW, 'rules');
    await render(<NewHouse />);
    expect(screen.getByText(words('door.newHouse.fromRules', { n: chores.length }))).toBeOnTheScreen();
  });
});
