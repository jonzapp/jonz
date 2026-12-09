import { BIN_NIGHT, buildStake, historyItems, REACTION_LABEL, wallEvents, type ActionRow, type DisputeRow, type WallRow, monthOf, wordsFor } from '@app/core';
import type { QueryClient } from '@tanstack/react-query';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Pressable, ScrollView, Text } from 'react-native';

import type { Housemate, HouseSnapshot } from '@/api/board';
import { loadHouse } from '@/api/board';
import { loadHistory, undoAction } from '@/api/history';
import { loadDealWhy } from '@/api/record';
import { castVote } from '@/api/disputes';
import { changeCrew, claimJohn, claimRoom, coverJohn, holdCover, markDone, removeFlag, rollCall, spendImmunity, spendSwap, undoCover, undoDone } from '@/api/johns';
import { pickPhoto } from '@/api/photos';
import { applyReset, previewReset } from '@/api/resets';
import { loadWall, setReaction, signPhoto } from '@/api/wall';
import { ToastProvider } from '@/components/toast';
import { houseKey, recordKey, stakeKey } from '@/hooks/keys';
import { assignment, snapshot } from '@/testing/house';
import { measureAt, measureNowhere } from '@/testing/layout';
import { testQueryClient } from '@/testing/query';

import { JohnSheetProvider, useJohnSheet, type JohnSheetFocus } from '.';
import { hoursFromNow as at, NOW } from '@/testing/clock';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn(() => Promise.resolve(false)) }));
jest.mock('@/api/johns', () => ({
  markDone: jest.fn(),
  rollCall: jest.fn(),
  changeCrew: jest.fn(),
  undoDone: jest.fn(),
  coverJohn: jest.fn(),
  claimJohn: jest.fn(),
  claimRoom: jest.fn(),
  holdCover: jest.fn(),
  undoCover: jest.fn(),
  spendImmunity: jest.fn(),
  spendSwap: jest.fn(),
  removeFlag: jest.fn(),
}));
jest.mock('@/api/disputes', () => ({ castVote: jest.fn(), raiseDispute: jest.fn() }));
jest.mock('@/api/photos', () => ({ pickPhoto: jest.fn(), uploadProof: jest.fn() }));
jest.mock('@/api/wall', () => ({ signPhoto: jest.fn(), loadWall: jest.fn(), setReaction: jest.fn() }));
jest.mock('@/api/resets', () => ({ previewReset: jest.fn(), applyReset: jest.fn() }));
jest.mock('@/api/supabase', () => ({ supabase: {} }));
// What can still be undone: nothing, unless a test says so.
jest.mock('@/api/history', () => ({ loadHistory: jest.fn(), undoAction: jest.fn() }));
jest.mock('@/api/record', () => ({ loadDealWhy: jest.fn(() => Promise.resolve(null)) }));

const HOUR = 3_600_000;

const MEGAN: Housemate = { userId: 'megan', name: 'Megan', photo: null, role: 'member', streak: 0, immunityTokenCount: 0, swapTokenCount: 0, prefs: { days: [], bestTime: null, rather: {} } };

/** Where the sheet is opened from, and what for. */
const OPENERS: [string, JohnSheetFocus?, string?][] = [['a1'], ['a3'], ['a4'], ['a5'], ['gone'], ['old'], ['a1', 'swap'], ['a1', 'cant'], ['a4', 'dispute'], ['a4', undefined, 'e1']];

/** Somewhere in the house: buttons that open the sheet on a John, and put it away. */
function Opener() {
  const sheet = useJohnSheet();
  return (
    <>
      {OPENERS.map(([id, focus, post]) => (
        <Pressable key={`${id}${focus ?? ''}${post ?? ''}`} accessibilityRole="button" onPress={() => sheet.open(id, focus, post)}>
          <Text>{post ? `Open ${id} from ${post}` : focus ? `Open ${id} at ${focus}` : `Open ${id}`}</Text>
        </Pressable>
      ))}
      <Pressable accessibilityRole="button" onPress={sheet.close}>
        <Text>Put it away</Text>
      </Pressable>
    </>
  );
}

async function show(house?: HouseSnapshot): Promise<QueryClient> {
  if (house) (loadHouse as jest.Mock).mockResolvedValue(house);
  const client = testQueryClient();
  await render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <JohnSheetProvider houseId="h1" userId="priya">
          <Opener />
        </JohnSheetProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(loadHouse).toHaveBeenCalled());
  return client;
}

/** Open the sheet on a John and wait for it. */
async function openOn(name: string) {
  await fireEvent.press(await screen.findByRole('button', { name }));
  return screen.findByTestId('john-sheet-body');
}

/** The house with these Johns this week, and these people. */
function house(assignments: HouseSnapshot['assignments'], members = snapshot().members, disputes: DisputeRow[] = []) {
  return snapshot({ assignments, members, disputes });
}

/** Priya, with what she holds changed. */
function priyaWith(tokens: Partial<Housemate>): Housemate[] {
  const [priya, ...rest] = snapshot().members;
  return [{ ...priya, ...tokens }, ...rest];
}

const binsOut = (overrides: Parameters<typeof assignment>[0] = {}) => assignment(overrides);
const samsBath = (overrides: Parameters<typeof assignment>[0] = {}) =>
  assignment({ id: 'a4', user_id: 'sam', name: 'Clean the bath', kind_name: 'Bathroom', points: 4, ...overrides });

beforeEach(() => {
  jest.clearAllMocks();
  (loadHouse as jest.Mock).mockResolvedValue(house([binsOut(), samsBath({ done_at: at(-1) })]));
  (loadHistory as jest.Mock).mockResolvedValue([]);
  (undoAction as jest.Mock).mockResolvedValue(undefined);
  (markDone as jest.Mock).mockResolvedValue(undefined);
  (rollCall as jest.Mock).mockResolvedValue(2);
  (changeCrew as jest.Mock).mockResolvedValue(2);
  (undoDone as jest.Mock).mockResolvedValue(undefined);
  (coverJohn as jest.Mock).mockResolvedValue(undefined);
  (claimJohn as jest.Mock).mockResolvedValue(1);
  (claimRoom as jest.Mock).mockResolvedValue(6);
  (undoCover as jest.Mock).mockResolvedValue(undefined);
  (spendImmunity as jest.Mock).mockResolvedValue(undefined);
  (spendSwap as jest.Mock).mockResolvedValue(undefined);
  (castVote as jest.Mock).mockResolvedValue(undefined);
  (pickPhoto as jest.Mock).mockResolvedValue(null);
  (signPhoto as jest.Mock).mockResolvedValue('https://photos.test/a3.jpg');
});

/** The sheet's buttons, but for an admin's Fix the result. */
function notChangeResult(body: ReturnType<typeof screen.getByTestId>) {
  const change = within(body).queryByTestId('change-result');
  const theirs = change ? within(change).queryAllByRole('button') : [];
  return within(body).queryAllByRole('button').filter((b) => !theirs.includes(b));
}

describe('the header', () => {
  it('says what the John is, its name, when it is due and what lateness costs', async () => {
    await show();
    expect(screen.queryByTestId('john-sheet-body')).toBeNull();
    await openOn('Open a1');
    expect(screen.getByRole('header', { name: 'Bins out' })).toBeOnTheScreen();
    // The kind on its tag, then the rest.
    expect(screen.getByTestId('kind-tag')).toHaveTextContent('Bins');
    expect(screen.getByText('Bins 2 pts')).toBeOnTheScreen();
    expect(screen.getByTestId('john-sheet-when')).toHaveTextContent(/^Due .+, late costs £1, missed £3$/);
  });

  it('says how often it comes round, from the John on the list it was dealt from', async () => {
    await show(house([binsOut({ john_id: 'j1', johns: { every_weeks: 2 } })]));
    await openOn('Open a1');
    expect(screen.getByText('Bins 2 pts, every 2 weeks')).toBeOnTheScreen();
  });

  it("says no more than lateness can still cost the John's owner this month, once a screen has read the Stake", async () => {
    const client = await show();
    const month = monthOf(new Date(NOW.getTime() + 48 * HOUR), 'Europe/London');
    // Priya has £2 of her £20 stake left to lose.
    await act(() =>
      client.setQueryData(
        stakeKey('h1'),
        buildStake({
          ledger: [{ id: 1, user_id: 'priya', kind: 'forfeit', amount_minor: -1800, month, counterparty_user_id: null, created_at: at(-1) }],
          closedMonths: [],
          memberIds: ['priya', 'sam'],
          stakeMinor: 2000,
          month,
        }),
      ),
    );
    await openOn('Open a1');
    expect(screen.getByTestId('john-sheet-when')).toHaveTextContent(/^Due .+, late costs £1, missed £2$/);
  });
});

describe('Why?', () => {
  const dealt = {
    to: 'priya',
    by: 'behind',
    weighed: [
      { userId: 'priya', standing: -2.5 },
      { userId: 'sam', standing: 1, last: true },
    ],
    away: [],
  };

  it('says why the John is yours and what slipping would cost, with how it added up folded away', async () => {
    await show(house([binsOut({ dealt })]));
    await openOn('Open a1');
    const why = screen.getByTestId('john-why');
    expect(within(why).getByText(words('john.why.label'))).toBeOnTheScreen();
    expect(within(why).getByTestId('why-answer')).toHaveTextContent(words('john.why.behind', { who: 'you' }));
    expect(within(why).getByTestId('why-stakes')).toHaveTextContent(
      /^If it isn’t done by .+, it’s missed\. A miss counts for nobody, so the work comes back to you/,
    );
    expect(within(why).queryByTestId('why-row')).toBeNull();

    await fireEvent.press(within(why).getByTestId('why-adds-up'));
    const rows = within(why).getAllByTestId('why-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(/You.*Dealt it.*−2\.5/);
    expect(rows[1]).toHaveTextContent(/Had it last time.*\+1/);
    expect(within(why).getByText(words('john.why.key'))).toBeOnTheScreen();
  });

  it('owns up to a John dealt before the deal kept its working, with nothing to fold open', async () => {
    await show();
    await openOn('Open a1');
    expect(await screen.findByTestId('why-answer')).toHaveTextContent(words('john.why.unknown'));
    expect(loadDealWhy).toHaveBeenCalledWith('a1');
    expect(screen.queryByTestId('why-adds-up')).toBeNull();
  });

  it("reads how a John was dealt when what it came with didn't say (an earlier week's, from the Track record)", async () => {
    (loadDealWhy as jest.Mock).mockResolvedValueOnce({ to: 'priya', by: 'only', weighed: [{ userId: 'priya', standing: 0 }], away: ['sam'] });
    await show();
    await openOn('Open a1');
    await waitFor(() => expect(screen.getByTestId('why-answer')).not.toHaveTextContent(words('john.why.unknown')));
    expect(screen.getByTestId('why-answer')).toHaveTextContent('You were the only one sharing it who’s home that day. Sam is away that day.');
  });

  it("says whose work a housemate's settled John counted as", async () => {
    const onlySam = { to: 'sam', by: 'only', weighed: [{ userId: 'sam', standing: 0 }], away: ['priya'] };
    await show(house([binsOut(), samsBath({ dealt: onlySam, done_at: at(-30), outcome: 'done' })]));
    await openOn('Open a4');
    expect(screen.getByTestId('why-answer')).toHaveTextContent(`${words('john.why.only', { who: 'Sam', you: false })} ${words('john.why.away', { names: 'You', one: false })}`);
    expect(screen.getByTestId('why-stakes')).toHaveTextContent(words('john.why.counts', { whose: 'Sam’s' }));
  });
});

describe('your open John', () => {
  it('ticks it, or takes a photo first', async () => {
    await show();
    const body = await openOn('Open a1');
    await fireEvent.press(within(body).getByRole('button', { name: words('john.row.markDone') }));
    expect(markDone).toHaveBeenCalledWith('a1');
    await fireEvent.press(within(body).getByRole('button', { name: words('john.sheet.addPhoto') }));
    expect(pickPhoto).toHaveBeenCalledWith('camera');
  });

  it('leads a photo John with the camera, then the library', async () => {
    await show(house([binsOut({ needs_photo: true })]));
    const body = await openOn('Open a1');
    expect(within(body).getByTestId('sheet-mark-done')).toHaveTextContent(words('today.nextUp.takePhoto'));
    await fireEvent.press(within(body).getByRole('button', { name: words('john.sheet.fromLibrary') }));
    expect(pickPhoto).toHaveBeenCalledWith('library');
  });

  it('says a refusal in the sheet', async () => {
    (markDone as jest.Mock).mockRejectedValue(new Error('That week has closed.'));
    await show();
    const body = await openOn('Open a1');
    await fireEvent.press(within(body).getByRole('button', { name: words('john.row.markDone') }));
    expect(await within(body).findByRole('alert')).toHaveTextContent('That week has closed.');
  });

  it("offers no way out without a skip or a swap", async () => {
    await show(house([binsOut(), samsBath()]));
    await openOn('Open a1');
    expect(screen.queryByTestId('if-you-cant')).toBeNull();
  });

  describe("opened at If you can't (Today's skip or swap)", () => {
    it('starts on the skip, ready to confirm, when a skip is all you hold', async () => {
      await show(house([binsOut(), samsBath()], priyaWith({ immunityTokenCount: 1 })));
      const body = await openOn('Open a1 at cant');
      expect(within(within(body).getByTestId('skip-confirm')).getByText(words('john.sheet.skipSentence', { john: 'Bins out', left: 0 }))).toBeOnTheScreen();
      expect(spendImmunity).not.toHaveBeenCalled();
    });

    it('starts on the swap when a swap is all you hold', async () => {
      await show(house([binsOut(), samsBath()], priyaWith({ swapTokenCount: 1 })));
      const body = await openOn('Open a1 at cant');
      expect(within(body).getByTestId('swap-picker')).toBeOnTheScreen();
    });

    it('offers both, with the tick, when you hold both', async () => {
      await show(house([binsOut(), samsBath()], priyaWith({ immunityTokenCount: 1, swapTokenCount: 1 })));
      const body = await openOn('Open a1 at cant');
      expect(within(body).getByTestId('tick-actions')).toBeOnTheScreen();
      expect(within(body).getByTestId('skip-row')).toBeOnTheScreen();
      expect(within(body).getByTestId('swap-row')).toBeOnTheScreen();
    });

    it('opens scrolled to them, should the tick above leave them out of view', async () => {
      // Jest lays nothing out: the sheet is 400 tall, its content 900, and If you can't starts at 500.
      measureAt(500);
      const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
      await show(house([binsOut(), samsBath()], priyaWith({ immunityTokenCount: 1, swapTokenCount: 1 })));
      const body = await openOn('Open a1 at cant');
      const anchor = within(body).getByTestId('sheet-anchor-cant');
      expect(anchor).toContainElement(within(body).getByTestId('if-you-cant'));
      await fireEvent(screen.getByTestId('sheet-scroll'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 400 } } });
      await fireEvent(screen.getByTestId('sheet-scroll'), 'contentSizeChange', 390, 900);
      await fireEvent(anchor, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 160 } } });
      expect(scrollTo).toHaveBeenCalledWith({ y: 500 - 16, animated: false });
      measureNowhere();
    });

    it('opens at the top when opened on the John itself', async () => {
      measureAt(500);
      const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
      await show(house([binsOut(), samsBath()], priyaWith({ immunityTokenCount: 1, swapTokenCount: 1 })));
      const body = await openOn('Open a1');
      await fireEvent(screen.getByTestId('sheet-scroll'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 400 } } });
      await fireEvent(screen.getByTestId('sheet-scroll'), 'contentSizeChange', 390, 900);
      await fireEvent(within(body).getByTestId('sheet-anchor-cant'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 160 } } });
      expect(scrollTo).not.toHaveBeenCalled();
      measureNowhere();
    });
  });

  describe('using a skip', () => {
    it('says what it means first, and can be called off', async () => {
      await show(house([binsOut()], priyaWith({ immunityTokenCount: 1 })));
      const body = await openOn('Open a1');
      expect(within(body).getByText(words('john.sheet.skipMeta', { skips: 1 }))).toBeOnTheScreen();
      await fireEvent.press(within(body).getByTestId('skip-row'));
      expect(within(within(body).getByTestId('skip-confirm')).getByText(words('john.sheet.skipSentence', { john: 'Bins out', left: 0 }))).toBeOnTheScreen();
      await fireEvent.press(within(body).getByRole('button', { name: words('common.shell.cancel') }));
      expect(within(body).queryByTestId('skip-confirm')).toBeNull();
      expect(spendImmunity).not.toHaveBeenCalled();
    });

    it('spends it on "Skip it"', async () => {
      await show(house([binsOut()], priyaWith({ immunityTokenCount: 2 })));
      const body = await openOn('Open a1');
      await fireEvent.press(within(body).getByTestId('skip-row'));
      expect(within(body).getByText(words('john.sheet.skipSentence', { john: 'Bins out', left: 1 }))).toBeOnTheScreen();
      await fireEvent.press(within(body).getByRole('button', { name: words('john.sheet.skipIt') }));
      expect(spendImmunity).toHaveBeenCalledWith('a1');
    });

    it('says a refusal where it was asked', async () => {
      (spendImmunity as jest.Mock).mockRejectedValue(new Error('You have no immunity left.'));
      await show(house([binsOut()], priyaWith({ immunityTokenCount: 1 })));
      const body = await openOn('Open a1');
      await fireEvent.press(within(body).getByTestId('skip-row'));
      await fireEvent.press(within(body).getByRole('button', { name: words('john.sheet.skipIt') }));
      expect(await within(within(body).getByTestId('skip-confirm')).findByRole('alert')).toHaveTextContent(
        'You have no immunity left.',
      );
    });
  });

  describe('swapping', () => {
    const swappable = () => house([binsOut(), samsBath()], priyaWith({ swapTokenCount: 1 }));

    it("offers the housemates' open Johns, and swaps for the one picked", async () => {
      await show(swappable());
      const body = await openOn('Open a1');
      expect(within(body).queryByTestId('skip-row')).toBeNull();
      await fireEvent.press(within(body).getByTestId('swap-row'));
      expect(within(body).getByText(words('john.sheet.swapBody', { john: 'Bins out' }))).toBeOnTheScreen();
      // One choice of n, to a screen reader.
      expect(within(body).getByLabelText(words('john.sheet.swapFor'))).toBeOnTheScreen();
      const choice = within(body).getByRole('radio', { name: /^Clean the bath, Sam, / });
      expect(choice).not.toBeChecked();
      expect(within(body).queryByTestId('swap-chosen')).toBeNull();
      expect(within(body).getByTestId('swap-them')).toBeDisabled();

      expect(within(body).getByTestId('swap-choice')).not.toHaveStyle({ backgroundColor: BIN_NIGHT.light.secondary });

      await fireEvent.press(choice);
      expect(choice).toBeChecked();
      // Ticked at the end of its row, never filled; the owner's initials keep their plate.
      expect(within(choice).getByTestId('swap-chosen')).toBeOnTheScreen();
      const row = within(body).getByTestId('swap-choice');
      expect(row).not.toHaveStyle({ backgroundColor: BIN_NIGHT.light.secondary });
      expect(within(row).getByTestId('avatar', { includeHiddenElements: true })).toHaveStyle({ backgroundColor: BIN_NIGHT.light.secondary });
      await fireEvent.press(within(body).getByRole('button', { name: words('john.swap.swap') }));
      expect(spendSwap).toHaveBeenCalledWith('a1', 'a4');
      // The John is Sam's now: the sheet goes.
      await waitFor(() => expect(screen.queryByTestId('john-sheet-body')).toBeNull());
    });

    it("doesn't offer a housemate's John that's already overdue", async () => {
      await show(house([binsOut(), samsBath({ due_at: at(-5) })], priyaWith({ swapTokenCount: 1 })));
      const body = await openOn('Open a1');
      // Only Johns not yet due trade (use_swap): with only Sam's overdue one, there's no swap to offer.
      expect(within(body).queryByTestId('swap-row')).toBeNull();
    });

    it('goes back to the tick on Cancel', async () => {
      await show(swappable());
      const body = await openOn('Open a1');
      await fireEvent.press(within(body).getByTestId('swap-row'));
      await fireEvent.press(within(body).getByTestId('swap-cancel'));
      expect(within(body).queryByTestId('swap-picker')).toBeNull();
      expect(within(body).getByTestId('tick-actions')).toBeOnTheScreen();
    });

    it('opens straight on the swap when asked to', async () => {
      await show(swappable());
      const body = await openOn('Open a1 at swap');
      expect(within(body).getByTestId('swap-picker')).toBeOnTheScreen();
    });

    it('says a refusal, and stays open', async () => {
      (spendSwap as jest.Mock).mockRejectedValue(new Error('Sam has ticked that one.'));
      await show(swappable());
      const body = await openOn('Open a1 at swap');
      await fireEvent.press(within(body).getByRole('radio', { name: /^Clean the bath/ }));
      await fireEvent.press(within(body).getByTestId('swap-them'));
      expect(await within(body).findByRole('alert')).toHaveTextContent('Sam has ticked that one.');
      expect(screen.getByTestId('john-sheet-body')).toBeOnTheScreen();
    });
  });
});

describe('a John done together, and help', () => {
  const MEGAN_HOME: Housemate = { ...MEGAN };
  const people = [...snapshot().members, MEGAN_HOME];
  /** Garden tidy for two: Priya's place (a1) and Sam's (a5), 4 pts each. */
  const garden = (mine: Parameters<typeof assignment>[0] = {}, sams: Parameters<typeof assignment>[0] = {}) => [
    assignment({ id: 'a1', name: 'Garden tidy', kind_name: 'Outside', points: 4, job_id: 'job1', ...mine }),
    assignment({ id: 'a5', user_id: 'sam', name: 'Garden tidy', kind_name: 'Outside', points: 4, job_id: 'job1', ...sams }),
  ];

  it('says who is on it, and ticks it with its roll call', async () => {
    await show(house(garden(), people));
    const body = await openOn('Open a1');
    const onIt = within(body).getByTestId('crew-part');
    expect(within(onIt).getByText(words('john.sheet.you'))).toBeOnTheScreen();
    expect(within(onIt).getByText('Sam')).toBeOnTheScreen();
    // No one-tap tick: Mark done asks who did it.
    expect(within(body).queryByRole('button', { name: words('john.crew.withHelp') })).toBeNull();
    await fireEvent.press(within(body).getByRole('button', { name: words('john.row.markDone') }));
    const call = within(body).getByTestId('roll-call');
    expect(within(body).getByTestId('roll-call-sub')).toHaveTextContent('8 pts, split between whoever did it');
    expect(within(call).getByRole('checkbox', { name: `You, ${words('john.crew.youDidIt')}` })).toBeDisabled();
    expect(within(call).getByRole('checkbox', { name: 'Sam' })).toBeChecked();
    expect(within(call).getByTestId('roll-call-split')).toHaveTextContent('8 pts ÷ 2, 4 pts each');
    expect(within(body).queryByTestId('crew-part')).toBeNull();

    // Sam wasn't there: a miss for Sam, and Sam's part comes to whoever did it.
    await fireEvent.press(within(call).getByRole('checkbox', { name: 'Sam' }));
    expect(within(call).getByRole('checkbox', { name: `Sam, ${words('john.crew.leftOff', { name: 'Sam' })}` })).not.toBeChecked();
    expect(within(call).getByTestId('roll-call-split')).toHaveTextContent('8 pts ÷ 1, 8 pts each');

    // Megan helped.
    await fireEvent.press(within(call).getByRole('button', { name: words('john.crew.addHelper') }));
    await fireEvent.press(within(call).getByRole('button', { name: 'Megan' }));
    expect(within(call).getByRole('checkbox', { name: `Megan, ${words('john.crew.helped')}` })).toBeChecked();
    expect(within(call).getByTestId('roll-call-split')).toHaveTextContent('8 pts ÷ 2, 4 pts each');

    await fireEvent.press(within(body).getByRole('button', { name: words('john.crew.markDone') }));
    expect(rollCall).toHaveBeenCalledWith('a1', ['priya', 'megan'], undefined);
    expect(markDone).not.toHaveBeenCalled();
  });

  it('goes back to the sheet on Cancel', async () => {
    await show(house(garden(), people));
    const body = await openOn('Open a1');
    await fireEvent.press(within(body).getByRole('button', { name: words('john.row.markDone') }));
    await fireEvent.press(within(body).getByRole('button', { name: words('common.shell.cancel') }));
    expect(within(body).queryByTestId('roll-call')).toBeNull();
    expect(within(body).getByTestId('crew-part')).toBeOnTheScreen();
  });

  it('adds a helper to a John done by one, and has nobody left to add once everyone is on it', async () => {
    await show(house([binsOut()]));
    const body = await openOn('Open a1');
    await fireEvent.press(within(body).getByRole('button', { name: words('john.crew.withHelp') }));
    const call = within(body).getByTestId('roll-call');
    expect(within(call).getByTestId('roll-call-split')).toHaveTextContent('2 pts ÷ 1, 2 pts each');
    await fireEvent.press(within(call).getByRole('button', { name: words('john.crew.addHelper') }));
    await fireEvent.press(within(call).getByRole('button', { name: 'Sam' }));
    expect(within(call).getByTestId('roll-call-split')).toHaveTextContent('2 pts ÷ 2, 1 pt each');
    await fireEvent.press(within(call).getByRole('button', { name: words('john.crew.addHelper') }));
    expect(within(call).getByText(words('john.crew.noMoreHelpers'))).toBeOnTheScreen();
    await fireEvent.press(within(body).getByRole('button', { name: words('john.crew.markDone') }));
    expect(rollCall).toHaveBeenCalledWith('a1', ['priya', 'sam'], undefined);
  });

  it('says who did it once ticked, and takes the whole roll call back from any of its places', async () => {
    const crew = [
      { user_id: 'priya', is_helper: false, points: 4 },
      { user_id: 'megan', is_helper: true, points: '4' },
    ];
    await show(house(garden({ done_at: at(-1), crew }, { absent_at: at(-1) }), people));
    const body = await openOn('Open a5');
    const did = within(body).getByTestId('crew-part');
    expect(within(did).getAllByTestId('crew-member')).toHaveLength(2);
    expect(within(did).getByText(words('john.crew.helped'))).toBeOnTheScreen();
    expect(within(did).getByText(words('john.crew.wasntThere'))).toBeOnTheScreen();
    expect(within(body).getByTestId('ticked-line')).toHaveTextContent(/^You ticked it .+ without Sam/);
    await fireEvent.press(within(body).getByRole('button', { name: words('john.row.undo') }));
    expect(undoDone).toHaveBeenCalledWith('a1');
  });
});

describe('your tick, being checked', () => {
  it('says how long it is open to questions, and undoes it', async () => {
    await show(house([binsOut({ done_at: at(-1) })]));
    const body = await openOn('Open a1');
    expect(within(body).getByTestId('ticked-line')).toHaveTextContent(/^You ticked this .+, questions close (today|tomorrow) \d\d:\d\d$/);
    expect(within(body).queryByRole('button', { name: words('john.row.markDone') })).toBeNull();
    await fireEvent.press(within(body).getByRole('button', { name: words('john.row.undo') }));
    expect(undoDone).toHaveBeenCalledWith('a1');
  });

  it('shows its photo while it is being checked', async () => {
    await show(house([binsOut({ done_at: at(-1), photo_path: 'h1/a1.jpg' })]));
    const body = await openOn('Open a1');
    const photo = await within(body).findByTestId('sheet-photo-image', { includeHiddenElements: true });
    expect(photo.props.source).toEqual({ uri: 'https://photos.test/a3.jpg' });
    expect(within(body).getByRole('button', { name: words('john.row.undo') })).toBeOnTheScreen();
  });

  it('says a refusal', async () => {
    (undoDone as jest.Mock).mockRejectedValue(new Error('It has stood.'));
    await show(house([binsOut({ done_at: at(-1) })]));
    const body = await openOn('Open a1');
    await fireEvent.press(within(body).getByRole('button', { name: words('john.row.undo') }));
    expect(await within(body).findByRole('alert')).toHaveTextContent('It has stood.');
  });
});

describe('changing who did it, afterwards (claims.md, last part)', () => {
  const people = [...snapshot().members, MEGAN];

  it('opens Who did it? again beside Undo on yours, keeps you on it, and saves who helped', async () => {
    await show(house([binsOut({ done_at: at(-1) })], people));
    const body = await openOn('Open a1');
    await fireEvent.press(within(body).getByRole('button', { name: words('john.crew.change') }));
    const list = within(body).getByTestId('crew-change');
    expect(within(body).getByTestId('crew-change-sub')).toHaveTextContent('2 pts, split between whoever did it. When it was done stays as it is.');
    expect(within(list).getByRole('checkbox', { name: `You, ${words('john.crew.youDidIt')}` })).toBeDisabled();
    expect(within(body).getByRole('button', { name: words('john.crew.save') })).toBeDisabled();
    await fireEvent.press(within(list).getByRole('button', { name: words('john.crew.addHelper') }));
    await fireEvent.press(within(list).getByRole('button', { name: 'Megan' }));
    expect(within(list).getByTestId('crew-change-split')).toHaveTextContent('2 pts ÷ 2, 1 pt each');
    await fireEvent.press(within(body).getByRole('button', { name: words('john.crew.save') }));
    await waitFor(() => expect(changeCrew).toHaveBeenCalledWith('a1', ['priya', 'megan']));
    await waitFor(() => expect(within(body).queryByTestId('crew-change')).toBeNull());
  });

  it("says you helped with a housemate's, beside Dispute", async () => {
    await show(house([binsOut(), samsBath({ done_at: at(-1) })], people));
    const body = await openOn('Open a4');
    await fireEvent.press(within(body).getByRole('button', { name: words('john.crew.iHelped') }));
    expect(within(body).getByTestId('crew-change-sub')).toHaveTextContent('Did you help Sam? 4 pts, split between whoever did it.');
    const list = within(body).getByTestId('crew-change');
    expect(within(list).getByRole('checkbox', { name: `Sam, ${words('john.crew.doer')}` })).toBeDisabled();
    expect(within(list).getByRole('checkbox', { name: `You, ${words('john.crew.helped')}` })).toBeChecked();
    expect(within(list).queryByRole('button', { name: words('john.crew.addHelper') })).toBeNull();
    await fireEvent.press(within(body).getByRole('button', { name: words('john.crew.iHelped') }));
    await waitFor(() => expect(changeCrew).toHaveBeenCalledWith('a4', ['sam', 'priya']));
  });

  it("lets an admin change who did anyone's, through the reset's numbers and its hazard button", async () => {
    (previewReset as jest.Mock).mockResolvedValue({
      kind: 'crew',
      week: null,
      month: '2026-10',
      people: { sam: { points: -2 }, megan: { points: 2 } },
      told: ['sam', 'megan'],
      reopened: 0,
      past_due: 0,
      flags: 0,
      disputes: 0,
      correction: false,
      nothing: false,
    });
    (applyReset as jest.Mock).mockResolvedValue('action-1');
    await show(house([binsOut(), samsBath({ done_at: at(-30), outcome: 'done' })], people));
    const body = await openOn('Open a4');
    await fireEvent.press(within(body).getByTestId('crew-change-admin'));
    const list = within(body).getByTestId('crew-change');
    expect(within(list).getAllByRole('checkbox')).toHaveLength(3);
    expect(within(body).queryByTestId('crew-change-reset')).toBeNull();
    await fireEvent.press(within(list).getByRole('checkbox', { name: 'Megan' }));
    const panel = within(await within(body).findByTestId('crew-change-reset'));
    expect(await panel.findByText('Megan +2, Sam −2 pts')).toBeOnTheScreen();
    expect(panel.getByText('Megan and Sam get a notification')).toBeOnTheScreen();
    await fireEvent.press(panel.getByRole('button', { name: words('john.crew.change') }));
    await waitFor(() => expect(applyReset).toHaveBeenCalledWith({ houseId: 'h1', kind: 'crew', assignment: 'a4', crew: ['sam', 'megan'] }));
  });

  it("doesn't offer an admin their own: they change it as whoever did it", async () => {
    await show(house([binsOut({ done_at: at(-1) })], people));
    const body = await openOn('Open a1');
    expect(within(body).queryByTestId('crew-change-admin')).toBeNull();
  });
});

describe('undo, now History is gone', () => {
  const move = (overrides: Partial<ActionRow>): ActionRow => ({
    id: 'm1',
    kind: 'tick',
    done_by: 'sam',
    subject_user_id: 'sam',
    assignment_id: 'a4',
    target_id: null,
    data: { name: 'Clean the bath' },
    created_at: at(-1),
    undone_at: null,
    undone_by: null,
    reach: 'admin',
    ...overrides,
  });

  it("offers an admin Undo for a housemate's tick, and undoes it", async () => {
    (loadHistory as jest.Mock).mockResolvedValue(historyItems([move({})]));
    await show();
    const body = await openOn('Open a4');
    const undo = await within(body).findByRole('button', { name: 'Undo: Sam ticked Clean the bath' });
    expect(undo).toHaveTextContent(words('wall.history.undo'));
    await fireEvent.press(undo);
    expect(undoAction).toHaveBeenCalledWith('m1');
  });

  it('leaves your own tick, being checked, to its own Undo', async () => {
    (loadHistory as jest.Mock).mockResolvedValue(historyItems([move({ done_by: 'priya', subject_user_id: 'priya', assignment_id: 'a1', data: { name: 'Bins out' }, reach: 'own' })]));
    await show(house([binsOut({ done_at: at(-1) })]));
    const body = await openOn('Open a1');
    await waitFor(() => expect(loadHistory).toHaveBeenCalled());
    expect(within(body).getByRole('button', { name: words('john.row.undo') })).toBeOnTheScreen();
    expect(within(body).queryByTestId('undo-move')).toBeNull();
  });

  it("says what a change of who did it undoes, beside your tick's own Undo", async () => {
    (loadHistory as jest.Mock).mockResolvedValue(
      historyItems([move({ kind: 'crew', done_by: 'priya', subject_user_id: 'priya', assignment_id: 'a1', data: { name: 'Bins out', how: 'added', added: ['sam'] }, reach: 'own' })]),
    );
    await show(house([binsOut({ done_at: at(-1) })]));
    const body = await openOn('Open a1');
    expect(await within(body).findByRole('button', { name: 'Undo: You added Sam to Bins out' })).toHaveTextContent('Undo: You added Sam to Bins out');
    expect(within(body).getByRole('button', { name: words('john.row.undo') })).toBeOnTheScreen();
  });

  it('says what each undoes when there is more than one, a swap from either side', async () => {
    (loadHistory as jest.Mock).mockResolvedValue(
      historyItems([
        move({ id: 'm1', kind: 'swap', done_by: 'priya', subject_user_id: 'sam', assignment_id: 'a1', target_id: 'a4', data: { name: 'Bins out', gave: 'Clean the bath' }, reach: 'own' }),
        move({ id: 'm2', kind: 'immunity', done_by: 'sam', data: { name: 'Clean the bath' } }),
      ]),
    );
    await show(house([binsOut(), samsBath()]));
    const body = await openOn('Open a4');
    expect(await within(body).findByRole('button', { name: 'Undo: You swapped Clean the bath for Sam’s Bins out' })).toBeOnTheScreen();
    expect(within(body).getByRole('button', { name: 'Undo: Sam used a skip on Clean the bath' })).toBeOnTheScreen();
  });
});

describe('opened from its Wall post', () => {
  const post = (reactions: WallRow['reactions']) => ({
    events: wallEvents(
      [{ id: 'e1', kind: 'done', user_id: 'sam', assignment_id: 'a4', data: { name: 'Clean the bath', points: 4 }, created_at: at(-1), assignments: null, reactions }],
      'priya',
    ),
    photos: {},
    older: null,
  });

  it("shows the post's four reactions, yours chosen, and gives one", async () => {
    (loadWall as jest.Mock).mockResolvedValue(post([{ user_id: 'priya', kind: 'nice' }]));
    // The database hasn't answered yet: the sheet already shows it.
    (setReaction as jest.Mock).mockReturnValue(new Promise<void>(() => undefined));
    await show();
    const body = await openOn('Open a4 from e1');
    const reactions = within(await within(body).findByTestId('john-reactions'));
    expect(reactions.getByRole('header', { name: words('wall.feed.reactions') })).toBeOnTheScreen();
    expect(reactions.getByRole('button', { name: words('wall.feed.reactionCount', { label: REACTION_LABEL.nice, count: 1 }) })).toBeSelected();
    await fireEvent.press(reactions.getByTestId('react-fire'));
    expect(setReaction).toHaveBeenCalledWith('e1', 'priya', 'fire', true);
    await waitFor(() =>
      expect(reactions.getByRole('button', { name: words('wall.feed.reactionCount', { label: REACTION_LABEL.fire, count: 1 }) })).toBeSelected(),
    );
  });

  it('has no reactions opened from anywhere else', async () => {
    (loadWall as jest.Mock).mockResolvedValue(post([]));
    await show();
    const body = await openOn('Open a4');
    expect(within(body).queryByTestId('john-reactions')).toBeNull();
    expect(loadWall).not.toHaveBeenCalled();
  });
});

describe("a housemate's John", () => {
  it("lets an admin change its result, through the reset's numbers and its hazard button", async () => {
    (previewReset as jest.Mock).mockResolvedValue({
      kind: 'result',
      week: null,
      month: '2026-10',
      people: { sam: { points: 2 } },
      told: ['sam'],
      reopened: 0,
      past_due: 0,
      flags: 0,
      disputes: 0,
      correction: false,
      nothing: false,
    });
    (applyReset as jest.Mock).mockResolvedValue('action-1');
    await show(house([binsOut(), samsBath()]));
    const body = await openOn('Open a4');
    await fireEvent.press(within(body).getByTestId('fix-result'));
    await fireEvent.press(within(body).getByTestId('result-done'));
    const panel = within(await within(body).findByTestId('reset-panel'));
    expect(await panel.findByText('Sam gets a notification')).toBeOnTheScreen();
    await fireEvent.press(panel.getByRole('button', { name: 'Mark it done' }));
    await waitFor(() =>
      expect(applyReset).toHaveBeenCalledWith({ houseId: 'h1', kind: 'result', assignment: 'a4', outcome: 'done' }),
    );
  });

  it('says whose it is while it is open, and that you can say you did it', async () => {
    await show(house([binsOut(), samsBath()]));
    const body = await openOn('Open a4');
    expect(within(body).getByText(words('john.sheet.theirs', { owner: 'Sam' }))).toBeOnTheScreen();
    expect(within(body).getByTestId('claim-body')).toHaveTextContent('Did it for Sam? Say so and its 4 pts are yours. Sam isn’t blamed.');
    // Besides an admin's Fix the result, which every John has.
    expect(notChangeResult(body).map((b) => b.props.accessibilityLabel ?? '')).toHaveLength(2);
  });

  it("offers nothing on a group's John you don't share", async () => {
    const dealt = { to: 'sam', by: 'behind', weighed: [{ userId: 'sam', standing: 0 }], away: [] };
    await show(house([binsOut(), samsBath({ group_name: 'Top floor', dealt })]));
    const body = await openOn('Open a4');
    expect(within(body).getByText(words('john.sheet.theirs', { owner: 'Sam' }))).toBeOnTheScreen();
    expect(within(body).queryByTestId('claim-body')).toBeNull();
    expect(notChangeResult(body)).toEqual([]);
  });

  it('says who ticked it and how long it is open to questions, and disputes it in place', async () => {
    await show();
    const body = await openOn('Open a4');
    expect(within(body).getByTestId('ticked-line')).toHaveTextContent(/^Sam ticked this .+, questions close (today|tomorrow) \d\d:\d\d$/);
    await fireEvent.press(within(body).getByRole('button', { name: words('john.dispute.open') }));
    expect(within(body).getByTestId('dispute-reason')).toBeOnTheScreen();
    expect(within(body).getByTestId('send-dispute')).toBeOnTheScreen();
  });

  it("shows a housemate's photo above Dispute, so it can be checked", async () => {
    await show(house([binsOut(), samsBath({ done_at: at(-1), photo_path: 'h1/a4.jpg' })]));
    const body = await openOn('Open a4');
    const photo = await within(body).findByTestId('sheet-photo-image', { includeHiddenElements: true });
    expect(photo.props.source).toEqual({ uri: 'https://photos.test/a3.jpg' });
    expect(signPhoto).toHaveBeenCalledWith('h1/a4.jpg');
    expect(within(body).getByRole('button', { name: words('john.dispute.open') })).toBeOnTheScreen();
  });

  it('waits for Dispute to be pressed, even when opened to dispute', async () => {
    await show();
    const body = await openOn('Open a4 at dispute');
    expect(within(body).queryByTestId('dispute-reason')).toBeNull();
    expect(within(body).getByRole('button', { name: words('john.dispute.open') })).toBeOnTheScreen();
  });
});

describe("covering a housemate's John", () => {
  it('offers "I did this" once it is past due and the grace, and covers it', async () => {
    await show(house([binsOut(), samsBath({ due_at: at(-5) })]));
    const body = await openOn('Open a4');
    expect(within(body).getByTestId('cover-body')).toHaveTextContent(/^Sam hasn’t done it\. If you do, it counts as Sam’s miss/);
    await fireEvent.press(within(body).getByRole('button', { name: words('john.sheet.coverIt') }));
    expect(coverJohn).toHaveBeenCalledWith('a4');
    expect(markDone).not.toHaveBeenCalled();
  });

  it("says when covering opens while it is still in the grace, on a John you can't say you did", async () => {
    const dealt = { to: 'sam', by: 'behind', weighed: [{ userId: 'sam', standing: 0 }], away: [] };
    await show(house([binsOut(), samsBath({ due_at: at(-1), group_name: 'Top floor', dealt })]));
    const body = await openOn('Open a4');
    expect(within(body).getByTestId('cover-soon')).toHaveTextContent(/^It’s still Sam’s to do\. Anyone else can cover it from /);
    expect(within(body).queryByRole('button', { name: words('john.sheet.coverIt') })).toBeNull();
  });

  it("says its owner is on it, and holds the cover off until then", async () => {
    await show(house([binsOut(), samsBath({ due_at: at(-5), cover_hold_ends_at: at(1) })]));
    const body = await openOn('Open a4');
    expect(within(body).getByTestId('cover-soon')).toHaveTextContent(/^Sam is on it\. Anyone else can cover it from /);
    expect(within(body).queryByRole('button', { name: words('john.sheet.coverIt') })).toBeNull();
  });

  it("lets the owner say they're on it once covers open, once", async () => {
    (holdCover as jest.Mock).mockResolvedValue(undefined);
    await show(house([binsOut({ due_at: at(-5) })]));
    const body = await openOn('Open a1');
    await fireEvent.press(within(body).getByTestId('on-it'));
    expect(holdCover).toHaveBeenCalledWith('a1');
  });

  it("doesn't offer it inside the grace", async () => {
    await show(house([binsOut({ due_at: at(-1) })]));
    expect(within(await openOn('Open a1')).queryByTestId('on-it')).toBeNull();
  });

  it("says until when the owner's hold lasts", async () => {
    await show(house([binsOut({ due_at: at(-5), cover_hold_ends_at: at(1) })]));
    const body = await openOn('Open a1');
    expect(within(body).queryByTestId('on-it')).toBeNull();
    expect(within(body).getByTestId('cover-held')).toHaveTextContent(/^You’re on it\. Covers wait until /);
  });

  it("says who covered it, and lets the coverer take it back", async () => {
    await show(house([binsOut(), samsBath({ due_at: at(-5), done_at: at(-1), covered_by: 'priya' })]));
    const body = await openOn('Open a4');
    expect(within(body).getByTestId('ticked-line')).toHaveTextContent(/^You covered this .+, questions close (today|tomorrow) \d\d:\d\d$/);
    await fireEvent.press(within(body).getByRole('button', { name: words('john.row.undo') }));
    expect(undoCover).toHaveBeenCalledWith('a4');
    expect(undoDone).not.toHaveBeenCalled();
  });
});

describe("saying you did a housemate's John", () => {
  it('says so before it can be covered, in the grace too, and claims it', async () => {
    await show(house([binsOut(), samsBath({ due_at: at(-1) })]));
    const body = await openOn('Open a4');
    expect(within(body).queryByTestId('cover-soon')).toBeNull();
    await fireEvent.press(within(body).getByRole('button', { name: words('john.sheet.coverIt') }));
    expect(claimJohn).toHaveBeenCalledWith('a4', undefined, undefined);
    expect(coverJohn).not.toHaveBeenCalled();
    expect(markDone).not.toHaveBeenCalled();
  });

  it("asks you to leave it once you're well ahead of the house", async () => {
    (claimRoom as jest.Mock).mockResolvedValue(0);
    await show(house([binsOut(), samsBath()]));
    const body = await openOn('Open a4');
    expect(await within(body).findByTestId('claim-cap')).toHaveTextContent(/^You’re well ahead of the house, so leave this one for Sam\./);
    expect(within(body).queryByRole('button', { name: words('john.sheet.coverIt') })).toBeNull();
    expect(claimRoom).toHaveBeenCalledWith('h1');
  });

  it("doesn't read how far ahead you are on your own John", async () => {
    await show(house([binsOut()]));
    await openOn('Open a1');
    expect(claimRoom).not.toHaveBeenCalled();
  });

  it('done with help, starts with its holder ticked as having helped, and says who did it', async () => {
    await show(house([binsOut(), samsBath()]));
    const body = await openOn('Open a4');
    await fireEvent.press(within(body).getByTestId('claim-with-help'));
    const holders = within(body).getAllByTestId('roll-call-holder');
    expect(holders.map((h) => h.props.accessibilityLabel)).toEqual([expect.stringMatching(/^You/), expect.stringMatching(/^Sam/)]);
    expect(within(body).getByText(words('john.crew.helped'))).toBeOnTheScreen();
    expect(within(body).getByTestId('roll-call-split')).toHaveTextContent('4 pts ÷ 2, 2 pts each');
    await fireEvent.press(within(body).getByTestId('roll-call-done'));
    expect(claimJohn).toHaveBeenCalledWith('a4', ['priya', 'sam'], undefined);
    expect(rollCall).not.toHaveBeenCalled();
  });

  it("unticked, its holder didn't help and isn't blamed: the John is yours", async () => {
    await show(house([binsOut(), samsBath()]));
    const body = await openOn('Open a4');
    await fireEvent.press(within(body).getByTestId('claim-with-help'));
    await fireEvent.press(within(body).getAllByTestId('roll-call-holder')[1]);
    expect(within(body).getByText(words('john.crew.notBlamed'))).toBeOnTheScreen();
    expect(within(body).getByTestId('roll-call-split')).toHaveTextContent('4 pts ÷ 1, 4 pts each');
    await fireEvent.press(within(body).getByTestId('roll-call-done'));
    expect(claimJohn).toHaveBeenCalledWith('a4', ['priya'], undefined);
  });

  it('cancelled, goes back to the John', async () => {
    await show(house([binsOut(), samsBath()]));
    const body = await openOn('Open a4');
    await fireEvent.press(within(body).getByTestId('claim-with-help'));
    await fireEvent.press(within(body).getByTestId('roll-call-cancel'));
    expect(within(body).getByTestId('claim-body')).toBeOnTheScreen();
  });

  it('tells its holder they are not blamed, and leaves the checking to the rest of the house', async () => {
    await show(house([binsOut({ done_at: at(-1), covered_by: 'sam', claimed: true })]));
    const body = await openOn('Open a1');
    expect(within(body).getByTestId('cover-of-yours')).toHaveTextContent('Sam did this for you, so you’re not blamed. The rest of the house checks it, not you.');
    expect(within(body).queryByRole('button', { name: words('john.dispute.open') })).toBeNull();
  });

  it('says who did it with you, and that they helped you', async () => {
    const crew = [
      { user_id: 'priya', is_helper: true, points: 2 },
      { user_id: 'megan', is_helper: true, points: 2 },
    ];
    await show(house([binsOut(), samsBath({ done_at: at(-1), covered_by: 'priya', claimed: true, crew })], [...snapshot().members, MEGAN]));
    const body = await openOn('Open a4');
    const [you, megan] = within(body).getAllByTestId('crew-member');
    expect(you).toHaveTextContent(/You2 pts$/);
    expect(megan).toHaveTextContent(/MeganHelped2 pts$/);
  });

  it('is yours to undo while it is checked', async () => {
    const claimed = samsBath({ done_at: at(-1), covered_by: 'priya', claimed: true });
    await show(house([binsOut(), claimed]));
    const body = await openOn('Open a4');
    expect(within(body).getByTestId('ticked-line')).toHaveTextContent(/^You ticked this .+, questions close/);
    await fireEvent.press(within(body).getByRole('button', { name: words('john.row.undo') }));
    expect(undoCover).toHaveBeenCalledWith('a4');
  });
});

describe("a John's History", () => {
  const move = (overrides: Partial<ActionRow>): ActionRow => ({
    id: 'm1',
    kind: 'cover',
    done_by: 'priya',
    subject_user_id: 'sam',
    assignment_id: 'a4',
    target_id: null,
    data: { name: 'Clean the bath' },
    created_at: at(-1),
    undone_at: null,
    undone_by: null,
    reach: 'own',
    ...overrides,
  });

  it('says what happened to it, newest first, then who it was dealt to', async () => {
    (loadHistory as jest.Mock).mockResolvedValue(historyItems([move({ id: 'm2', kind: 'flag', done_by: 'sam', created_at: at(-20) }), move({})]));
    await show(house([binsOut(), samsBath({ done_at: at(-1), covered_by: 'priya', claimed: true })]));
    const body = await openOn('Open a4');
    const history = await within(body).findByTestId('john-history');
    const lines = within(history).getAllByTestId('john-history-line');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toHaveTextContent(/^You did Sam’s Clean the bath/);
    expect(lines[1]).toHaveTextContent(/^Sam flagged Clean the bath/);
    expect(lines[2]).toHaveTextContent(/^Dealt to Sam/);
  });

  it("isn't there on a John nobody has touched", async () => {
    await show(house([binsOut(), samsBath()]));
    const body = await openOn('Open a4');
    await waitFor(() => expect(loadHistory).toHaveBeenCalled());
    expect(within(body).queryByTestId('john-history')).toBeNull();
  });

  it('on a John done early, says only what was done: nobody was dealt it, and Why says so', async () => {
    (loadHistory as jest.Mock).mockResolvedValue(historyItems([move({ kind: 'tick', done_by: 'priya', subject_user_id: 'priya', assignment_id: 'a1', data: { name: 'Bins out' } })]));
    await show(house([binsOut({ done_at: at(-1), done_early: true }), samsBath()]));
    const body = await openOn('Open a1');
    const history = await within(body).findByTestId('john-history');
    const lines = within(history).getAllByTestId('john-history-line');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toHaveTextContent(/^You ticked Bins out/);
    expect(within(body).getByText(words('john.why.early'))).toBeOnTheScreen();
  });
});

describe("an earlier week's John", () => {
  // Last week, from the Track record's rows: Sam mopped the hall, with a photo.
  const record = {
    weeks: [{ id: 'w0', starts_on: '2026-11-02', starts_at: at(-216), ends_at: at(-48) }],
    shares: [],
    johns: [{ id: 'old', week_id: 'w0', user_id: 'sam', name: 'Mop the hall', points: 2, due_at: at(-120), done_at: at(-121), outcome: 'done', excused: false, covered_by: null, photo_path: 'h1/old/p.jpg' }],
    crew: [],
    away: [],
  };

  it('says it was dealt when its own week began, and shows its photo', async () => {
    (loadHistory as jest.Mock).mockResolvedValue(
      historyItems([
        {
          id: 'm1', kind: 'tick', done_by: 'sam', subject_user_id: 'sam', assignment_id: 'old', target_id: null,
          data: { name: 'Mop the hall' }, created_at: at(-121), undone_at: null, undone_by: null, reach: 'own',
        },
      ]),
    );
    (signPhoto as jest.Mock).mockResolvedValue('https://signed/old');
    const client = await show();
    await act(async () => {
      client.setQueryData(recordKey('h1'), record);
    });
    const body = await openOn('Open old');
    expect(within(body).getByTestId('john-sheet-name')).toHaveTextContent('Mop the hall');
    const lines = within(await within(body).findByTestId('john-history')).getAllByTestId('john-history-line');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toHaveTextContent(/^Dealt to Sam.*Mon 2 Nov$/);
    await waitFor(() => expect(signPhoto).toHaveBeenCalledWith('h1/old/p.jpg'));
  });
});

describe('a disputed John', () => {
  const dispute = (votes: DisputeRow['dispute_votes'] = [{ user_id: 'megan', upholds: true }]): DisputeRow => ({
    id: 'd1',
    assignment_id: 'a4',
    raised_by: 'megan',
    reason: 'Ring round the bath',
    closes_at: at(17.5),
    dispute_votes: votes,
  });
  const disputed = (votes?: DisputeRow['dispute_votes']) =>
    house([binsOut(), samsBath({ done_at: at(-2) })], [...snapshot().members, MEGAN], [dispute(votes)]);

  it('shows the reason beside the owner, and the tally', async () => {
    await show(disputed());
    const body = await openOn('Open a4');
    expect(within(body).getByTestId('john-sheet-when')).toHaveTextContent('Disputed by Megan');
    expect(within(body).getByText('“Ring round the bath”')).toBeOnTheScreen();
    expect(within(body).getByTestId('tally')).toHaveTextContent(/^0 done, 1 not done, closes in 1[78]h$/);
    expect(within(body).getByRole('button', { name: words('john.dispute.done') })).not.toBeSelected();
    expect(within(body).getByRole('button', { name: words('john.dispute.notDone') })).not.toBeSelected();
  });

  it('counts your vote, puts itself away, and says where to change it', async () => {
    await show(disputed());
    const body = await openOn('Open a4');
    await fireEvent.press(within(body).getByRole('button', { name: words('john.dispute.done') }));
    expect(castVote).toHaveBeenCalledWith('d1', false);
    await waitFor(() => expect(screen.queryByTestId('john-sheet-body')).toBeNull());
    expect(screen.getByText(words('john.sheet.voted'))).toBeOnTheScreen();
  });

  it('shows the vote you cast as chosen', async () => {
    await show(
      disputed([
        { user_id: 'megan', upholds: true },
        { user_id: 'priya', upholds: false },
      ]),
    );
    const body = await openOn('Open a4');
    expect(within(body).getByTestId('tally')).toHaveTextContent(/^1 done, 1 not done/);
    expect(within(body).getByRole('button', { name: words('john.dispute.done') })).toBeSelected();
    expect(within(body).getByRole('button', { name: words('john.dispute.notDone') })).not.toBeSelected();
  });

  it('says a refusal, and stays open', async () => {
    (castVote as jest.Mock).mockRejectedValue(new Error('The vote has closed.'));
    await show(disputed());
    const body = await openOn('Open a4');
    await fireEvent.press(within(body).getByRole('button', { name: words('john.dispute.notDone') }));
    expect(await within(body).findByRole('alert')).toHaveTextContent('The vote has closed.');
    expect(screen.queryByText(words('john.sheet.voted'))).toBeNull();
  });

  it('only tells the owner the house is voting', async () => {
    await show(
      house([binsOut({ done_at: at(-2) })], [...snapshot().members, MEGAN], [{ ...dispute(), assignment_id: 'a1' }]),
    );
    const body = await openOn('Open a1');
    expect(within(body).getByText(words('john.sheet.yourTick'))).toBeOnTheScreen();
    expect(within(body).queryByRole('button', { name: words('john.dispute.done') })).toBeNull();
    expect(within(body).getByRole('button', { name: words('john.sheet.answerPhoto') })).toBeOnTheScreen();
  });

  it('tells the owner in a house of two that a photo settles it', async () => {
    const [priya] = snapshot().members;
    await show(house([binsOut({ done_at: at(-2) })], [priya, MEGAN], [{ ...dispute(), assignment_id: 'a1' }]));
    const body = await openOn('Open a1');
    expect(within(body).getByTestId('your-tick')).toHaveTextContent(/^Only Megan can vote, so a photo settles it\./);
    expect(within(body).getByRole('button', { name: words('john.sheet.answerPhoto') })).toBeOnTheScreen();
  });

  it('leaves the owner of a covered John out of the vote on the cover', async () => {
    await show(
      house(
        [binsOut({ done_at: at(-2), covered_by: 'sam' })],
        [...snapshot().members, MEGAN],
        [{ ...dispute(), assignment_id: 'a1' }],
      ),
    );
    const body = await openOn('Open a1');
    expect(within(body).getByTestId('cover-of-yours')).toHaveTextContent(words('john.sheet.coverOfYours', { name: 'Sam' }));
    expect(within(body).queryByRole('button', { name: words('john.dispute.done') })).toBeNull();
  });
});

describe('a settled John', () => {
  it('says it was done on time, in its header, with the photo receipt signed for it', async () => {
    await show(
      house([
        binsOut(),
        assignment({ id: 'a3', name: 'Wipe the hob', kind_name: 'Kitchen', due_at: at(-30), done_at: at(-40), outcome: 'done', photo_path: 'h1/a3.jpg' }),
      ]),
    );
    const body = await openOn('Open a3');
    expect(within(body).getByTestId('john-sheet-when')).toHaveTextContent(/^You did it on time, .+\.$/);
    const photo = await within(body).findByTestId('sheet-photo-image', { includeHiddenElements: true });
    expect(photo.props.source).toEqual({ uri: 'https://photos.test/a3.jpg' });
    expect(signPhoto).toHaveBeenCalledWith('h1/a3.jpg');
    // Only an admin's Fix the result, which every John has.
    expect(notChangeResult(body)).toEqual([]);
  });

  it.each([
    [{ done_at: at(-1), outcome: 'late' as const }, /^Sam did it late, .+\.$/],
    [{ excused: true }, /^Sam used a skip on it, so there’s no forfeit\.$/],
    [{ due_at: at(-30), outcome: 'missed' as const }, /^It was missed\.$/],
  ])('says what happened, in place of what lateness would cost: %o', async (how, words) => {
    await show(house([binsOut(), samsBath(how)]));
    const body = await openOn('Open a4');
    expect(within(body).getByTestId('john-sheet-when')).toHaveTextContent(words);
    expect(within(body).queryByTestId('sheet-photo')).toBeNull();
    expect(signPhoto).not.toHaveBeenCalled();
  });
});

describe('an open flag', () => {
  const flag = { john_id: 'j-bins', flagged_at: at(-1), due_at: at(11) };

  it('lets whoever raised it take it down, and closes', async () => {
    (removeFlag as jest.Mock).mockResolvedValue(undefined);
    await show(house([binsOut(), samsBath({ ...flag, flagged_by: 'priya' })], priyaWith({ role: 'member' })));
    const body = within(await openOn('Open a4'));
    expect(body.getByText(words('today.onCall.removeBody', { holder: 'Sam' }))).toBeOnTheScreen();
    await fireEvent.press(body.getByTestId('remove-flag'));
    await waitFor(() => expect(removeFlag).toHaveBeenCalledWith('a4'));
    await waitFor(() => expect(screen.queryByTestId('john-sheet-body')).toBeNull());
  });

  it('says a skip on a flag passes it on', async () => {
    await show(house([binsOut({ ...flag, flagged_by: 'sam' })], priyaWith({ immunityTokenCount: 1 })));
    const body = within(await openOn('Open a1'));
    await fireEvent.press(body.getByTestId('skip-row'));
    expect(body.getByTestId('skip-flag-note')).toHaveTextContent(words('john.sheet.skipFlagNote'));
  });

  it('keeps the note off a skip on a day John', async () => {
    await show(house([binsOut()], priyaWith({ immunityTokenCount: 1 })));
    const body = within(await openOn('Open a1'));
    await fireEvent.press(body.getByTestId('skip-row'));
    expect(body.queryByTestId('skip-flag-note')).toBeNull();
  });

  it('tells whoever has a housemate’s flag who can take it down, with no way to do it themselves', async () => {
    await show(house([binsOut({ ...flag, flagged_by: 'sam' })], priyaWith({ role: 'member' })));
    const body = within(await openOn('Open a1'));
    expect(body.getByText(words('today.onCall.onlyRaiser', { name: 'Sam' }))).toBeOnTheScreen();
    expect(body.queryByTestId('remove-flag')).toBeNull();
  });

  it('lets an admin take down anyone’s flag', async () => {
    await show(house([binsOut(), samsBath({ ...flag, flagged_by: 'sam' })]));
    const body = within(await openOn('Open a4'));
    expect(body.getByTestId('remove-flag')).toBeOnTheScreen();
  });

  it('offers nothing once the flag is ticked', async () => {
    await show(house([binsOut(), samsBath({ ...flag, flagged_by: 'priya', done_at: at(-0.5) })], priyaWith({ role: 'member' })));
    const body = within(await openOn('Open a4'));
    expect(body.queryByTestId('remove-flag')).toBeNull();
  });
});

it('puts itself away', async () => {
  await show();
  await openOn('Open a1');
  await fireEvent.press(screen.getByRole('button', { name: 'Put it away' }));
  expect(screen.queryByTestId('john-sheet-body')).toBeNull();
});

it('opens on nothing for a John the board does not have', async () => {
  await show();
  await fireEvent.press(await screen.findByRole('button', { name: 'Open gone' }));
  expect(screen.queryByTestId('john-sheet-body')).toBeNull();
});

it('follows the John live, and closes when it goes (a re-deal)', async () => {
  const client = await show();
  await openOn('Open a1');
  expect(screen.getByRole('header', { name: 'Bins out' })).toBeOnTheScreen();

  // Ticked underneath the open sheet, from another phone: it follows.
  (loadHouse as jest.Mock).mockResolvedValue(house([binsOut({ done_at: at(0) })]));
  await act(() => client.invalidateQueries({ queryKey: houseKey('h1') }));
  expect(await screen.findByTestId('ticked-line')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: words('john.row.markDone') })).toBeNull();

  // Re-dealt: the John is gone, and so is the sheet.
  (loadHouse as jest.Mock).mockResolvedValue(house([binsOut({ id: 'a9' })]));
  await act(() => client.invalidateQueries({ queryKey: houseKey('h1') }));
  await waitFor(() => expect(screen.queryByTestId('john-sheet-body')).toBeNull());
  // And it stays shut when that id comes back.
  (loadHouse as jest.Mock).mockResolvedValue(snapshot());
  await act(() => client.invalidateQueries({ queryKey: houseKey('h1') }));
  expect(screen.queryByTestId('john-sheet-body')).toBeNull();
});

it('needs the provider above it', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  await expect(render(<Opener />)).rejects.toThrow(/JohnSheetProvider/);
});
