import { wordsFor } from '@app/core';
import { QueryClientProvider } from '@tanstack/react-query';
import { Link, Redirect, router, Stack } from 'expo-router';
import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { loadHouse } from '@/api/board';
import HouseLayout from '@/app/(house)/_layout';
import HouseStack, { unstable_settings as houseStackSettings } from '@/app/(house)/house/_layout';
import WeekStack, { unstable_settings as weekStackSettings } from '@/app/(house)/week/_layout';
import YouStack, { unstable_settings as youStackSettings } from '@/app/(house)/you/_layout';
import { TitleBar } from '@/components/title-bar';
import { useFollowPages } from '@/hooks/use-back';
import { foldRail } from '@/hooks/use-rail';
import { assignment, snapshot } from '@/testing/house';
import { testQueryClient } from '@/testing/query';
import { NOW } from '@/testing/clock';

const words = wordsFor('en', 'housemates');

// The real house layout (the tabs, the rail, the live channel, the John
// sheet and the toasts) and House's own stack, with stand-in screens.
jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn() }));
// What the John sheet can do, which the layout mounts.
jest.mock('@/api/disputes', () => ({ castVote: jest.fn(), raiseDispute: jest.fn() }));
jest.mock('@/api/johns', () => ({ markDone: jest.fn(), undoDone: jest.fn(), spendImmunity: jest.fn() }));
jest.mock('@/api/photos', () => ({ pickPhoto: jest.fn(), uploadProof: jest.fn() }));
jest.mock('@/api/resets', () => ({ previewReset: jest.fn(), applyReset: jest.fn() }));
jest.mock('@/api/reports', () => ({ myReports: jest.fn(async () => []), sendReport: jest.fn(), pickScreenshot: jest.fn() }));
jest.mock('@/api/tours', () => ({ saveToursSaved: jest.fn(async () => undefined) }));
jest.mock('@/api/supabase', () => ({ supabase: { auth: { getSession: jest.fn(() => Promise.resolve({ data: { session: null } })) } } }));
jest.mock('@/api/live-stream', () => ({ openLiveStream: jest.fn(() => jest.fn()) }));
jest.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ session: { user: { id: 'priya' } }, house: { id: 'h1', name: 'Flat 3' } }),
}));
// The chat with Jonz itself, which the side panel holds from laptop width.
jest.mock('@/components/house/ask-jonz', () => ({
  AskJonz: ({ bar }: { bar: (bar: import('@/components/house/ask-jonz').AskBar) => React.ReactNode }) => {
    const { Text: Words, View: Box } = jest.requireActual('react-native');
    return (
      <Box>
        {bar({ title: 'Ask Jonz', unseen: true, lead: null, actions: null, back: null })}
        <Words>Chat with Jonz</Words>
      </Box>
    );
  },
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 412, height: 915, scale: 1, fontScale: 1 })),
}));

/** A pushed page as the real ones are: a title bar with back (to House unless it says), then its words. */
function Pushed({ name, back = '/house', backLabel = words('common.section.house') }: { name: string; back?: string; backLabel?: string }) {
  return (
    <View>
      <TitleBar title={name} back={back as '/house'} backLabel={backLabel} />
      <Text>{`${name} screen`}</Text>
    </View>
  );
}

/** The root layout's part in it: a stack, following which page opened which, as the app's root layout does. */
function Root() {
  useFollowPages();
  return <Stack screenOptions={{ headerShown: false }} />;
}

async function open(url = '/today') {
  const client = testQueryClient();
  await renderRouter(
    {
      _layout: () => (
        <QueryClientProvider client={client}>
          <Root />
        </QueryClientProvider>
      ),
      '(house)/_layout': HouseLayout,
      '(house)/today': () => (
        <View>
          <Text>Today screen</Text>
          <Link href="/house/describe">Describe your house</Link>
          <Link href="/house/stake">To the Stake</Link>
          <Link href="/week/record">Your weeks</Link>
        </View>
      ),
      // Week, as a stack: the week, then the track record and one person's breakdown it pushes.
      '(house)/week/_layout': { default: WeekStack, unstable_settings: weekStackSettings },
      '(house)/week/index': () => (
        <View>
          <TitleBar title="Week" ask />
          <Text>Week screen</Text>
          <Link href="/week/record">Track record on Week</Link>
        </View>
      ),
      '(house)/week/record/index': () => (
        <View>
          <Pushed name="Track record" back="/week" backLabel={words('common.section.week')} />
          <Link href="/week/record/ivy">Ivy on the grid</Link>
        </View>
      ),
      '(house)/week/record/[userId]': () => <Pushed name="Ivy's record" back="/week/record" backLabel="Track record" />,
      // As the module is, so the anchor under a page opened from a link applies.
      '(house)/house/_layout': { default: HouseStack, unstable_settings: houseStackSettings },
      '(house)/house/index': () => (
        <View>
          <Text>House screen</Text>
          <Link href="/house/wall">To the Wall</Link>
          <Link href="/week/record">Track record on House</Link>
          <Link href="/house/people/ivy">Ivy on House</Link>
        </View>
      ),
      '(house)/house/people/[userId]': () => (
        <View>
          <Pushed name="Ivy" />
          <Link href={{ pathname: '/week/record/[userId]', params: { userId: 'ivy', span: 'year' } }}>Track record of Ivy</Link>
        </View>
      ),
      '(house)/house/wall': () => <Pushed name="Wall" />,
      '(house)/house/board': () => <Pushed name="Board" />,
      '(house)/you/_layout': { default: YouStack, unstable_settings: youStackSettings },
      // An old link to a page that moved: it only sends you on.
      '(house)/house/prefs': () => <Redirect href="/you/prefs" />,
      '(house)/you/prefs': () => <Pushed name="Preferences" back="/you" backLabel={words('common.section.you')} />,
      '(house)/you/index': () => (
        <View>
          <Text>You screen</Text>
          <Link href="/privacy">Privacy</Link>
        </View>
      ),
      // Outside the house's tabs, as the real one is: its back names the front door.
      privacy: () => <Pushed name="Privacy" back="/" backLabel={words('common.shell.back')} />,
      '(house)/house/stake': () => <Pushed name="Stake" />,
      '(house)/house/johns': () => <Pushed name="Johns" />,
      // As the chat is once its Johns are added: a row on to the John list.
      '(house)/house/describe': () => (
        <View>
          <Pushed name="Describe" />
          <Text onPress={() => router.dismissTo('/house/johns')}>Open the list</Text>
        </View>
      ),
    },
    { initialUrl: url },
  );
}

/** A dispute on Sam's tick that Priya hasn't voted on yet. */
function waitingForPriya() {
  return snapshot({
    assignments: [
      ...snapshot().assignments.slice(0, 3),
      assignment({ id: 'a4', user_id: 'sam', name: 'Clean the bath', done_at: new Date(NOW.getTime() - 3_600_000).toISOString() }),
    ],
    disputes: [
      {
        id: 'd1',
        assignment_id: 'a4',
        raised_by: 'cal',
        reason: 'Ring round the bath',
        closes_at: new Date(NOW.getTime() + 3_600_000).toISOString(),
        dispute_votes: [{ user_id: 'cal', upholds: true }],
      },
    ],
  });
}

/** The title bar's back, by where it says it goes. */
function backTo(place: string) {
  return screen.getByRole('button', { name: words('common.shell.backTo', { place }) });
}

beforeEach(() => {
  jest.clearAllMocks();
  (loadHouse as jest.Mock).mockResolvedValue(snapshot());
});

describe('on a phone', () => {
  it('has a tab for each of the four places, and moves between them', async () => {
    await open();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    expect(screen.getByText('Today screen')).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: words('common.section.today') })).toBeSelected();

    await fireEvent.press(screen.getByRole('tab', { name: words('common.section.week') }));
    expect(screen).toHavePathname('/week');
    expect(screen.getByText('Week screen')).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: words('common.section.week') })).toBeSelected();
    expect(screen.getByRole('tab', { name: words('common.section.today') })).not.toBeSelected();

    await fireEvent.press(screen.getByRole('tab', { name: words('common.section.house') }));
    expect(screen).toHavePathname('/house');
    expect(screen.getByText('House screen')).toBeOnTheScreen();

    // You, last: your own settings, help and leaving.
    await fireEvent.press(screen.getByRole('tab', { name: words('common.section.you') }));
    expect(screen).toHavePathname('/you');
    expect(screen.getByText('You screen')).toBeOnTheScreen();
  });

  it('has no Wall, Table or Stake tab, and no wordmark strip', async () => {
    await open();
    for (const gone of [words('common.section.wall'), words('common.section.table'), words('common.section.stake')]) {
      expect(screen.queryByRole('tab', { name: gone })).toBeNull();
    }
    expect(screen.queryByLabelText('Jonz')).toBeNull();
  });

  it("counts the disputes waiting for your vote on Today's tab, and says so", async () => {
    (loadHouse as jest.Mock).mockResolvedValue(waitingForPriya());
    await open('/week');
    const today = await screen.findByRole('tab', { name: words('common.shell.tab', { label: words('common.section.today'), toVote: 1 }) });
    // The badge itself is silent: the tab's name says it.
    expect(within(today).getByTestId('count-badge', { includeHiddenElements: true })).toHaveTextContent('1');
    // The other tabs have nothing to count.
    expect(screen.queryAllByTestId('count-badge', { includeHiddenElements: true })).toHaveLength(1);
  });

  it('shows no badge when nothing waits for your vote', async () => {
    await open();
    expect(await screen.findByRole('tab', { name: words('common.section.today') })).toBeOnTheScreen();
    expect(screen.queryByTestId('count-badge', { includeHiddenElements: true })).toBeNull();
  });

  it("keeps the tabs on a page House pushes, and its back goes to House", async () => {
    await open('/house');
    await fireEvent.press(screen.getByRole('link', { name: 'To the Wall' }));
    expect(screen).toHavePathname('/house/wall');
    expect(screen.getByText('Wall screen')).toBeOnTheScreen();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    expect(screen.getByRole('tab', { name: words('common.section.house') })).toBeSelected();

    await fireEvent.press(screen.getByRole('button', { name: words('common.shell.backTo', { place: words('common.section.house') }) }));
    expect(screen).toHavePathname('/house');
    expect(screen.getByText('House screen')).toBeOnTheScreen();
  });

  it('has no tabs on the kitchen board, so a kid stays on it', async () => {
    await open('/house/board');
    expect(screen.getByText('Board screen')).toBeOnTheScreen();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
  });

  it('puts House under a page opened straight from a link, so back has somewhere to go', async () => {
    await open('/house/stake');
    expect(screen.getByText('Stake screen')).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: words('common.section.house') })).toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: words('common.shell.backTo', { place: words('common.section.house') }) }));
    expect(screen).toHavePathname('/house');
  });

  it('goes back to Today from a House page opened from Today, and leaves House as it was', async () => {
    await open('/today');
    await fireEvent.press(screen.getByRole('link', { name: 'To the Stake' }));
    expect(screen).toHavePathname('/house/stake');
    await fireEvent.press(backTo(words('common.section.today')));
    expect(screen).toHavePathname('/today');
    expect(screen.getByText('Today screen')).toBeOnTheScreen();
    // House's tab opens on House, not on the page Today opened.
    await fireEvent.press(screen.getByRole('tab', { name: words('common.section.house') }));
    expect(screen).toHavePathname('/house');
  });

  it('goes back to Today from the John list the describe chat opens, not to the chat', async () => {
    await open('/today');
    await fireEvent.press(screen.getByRole('link', { name: 'Describe your house' }));
    expect(screen).toHavePathname('/house/describe');
    await fireEvent.press(screen.getByText('Open the list'));
    expect(screen).toHavePathname('/house/johns');
    await fireEvent.press(backTo(words('common.section.today')));
    expect(screen).toHavePathname('/today');
    expect(screen.getByText('Today screen')).toBeOnTheScreen();
  });

  it('goes back to House from Track record opened on House, and leaves Week on the week', async () => {
    await open('/house');
    await fireEvent.press(screen.getByRole('link', { name: 'Track record on House' }));
    expect(screen).toHavePathname('/week/record');
    await fireEvent.press(backTo(words('common.section.house')));
    expect(screen).toHavePathname('/house');
    expect(screen.getByText('House screen')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('tab', { name: words('common.section.week') }));
    expect(screen).toHavePathname('/week');
    expect(screen.getByText('Week screen')).toBeOnTheScreen();
  });

  it('goes back to Week from Track record opened on Week, and to Today from Today', async () => {
    await open('/week');
    await fireEvent.press(screen.getByRole('link', { name: 'Track record on Week' }));
    expect(screen).toHavePathname('/week/record');
    await fireEvent.press(backTo(words('common.section.week')));
    expect(screen).toHavePathname('/week');

    await open('/today');
    await fireEvent.press(screen.getByRole('link', { name: 'Your weeks' }));
    expect(screen).toHavePathname('/week/record');
    await fireEvent.press(backTo(words('common.section.today')));
    expect(screen).toHavePathname('/today');
  });

  it("goes back from a housemate's own track record to them, by name, and from their page to House", async () => {
    await open('/house');
    await fireEvent.press(screen.getByRole('link', { name: 'Ivy on House' }));
    expect(screen).toHavePathname('/house/people/ivy');
    await fireEvent.press(screen.getByRole('link', { name: 'Track record of Ivy' }));
    expect(screen).toHavePathname('/week/record/ivy');
    await fireEvent.press(backTo('Ivy'));
    expect(screen).toHavePathname('/house/people/ivy');
    expect(screen.getByText('Ivy screen')).toBeOnTheScreen();
    await fireEvent.press(backTo(words('common.section.house')));
    expect(screen).toHavePathname('/house');
  });

  it('goes back through Track record to where it was opened: a person, then the grid, then House', async () => {
    await open('/house');
    await fireEvent.press(screen.getByRole('link', { name: 'Track record on House' }));
    await fireEvent.press(screen.getByRole('link', { name: 'Ivy on the grid' }));
    expect(screen).toHavePathname('/week/record/ivy');
    await fireEvent.press(backTo('Track record'));
    expect(screen).toHavePathname('/week/record');
    await fireEvent.press(backTo(words('common.section.house')));
    expect(screen).toHavePathname('/house');
  });

  it('goes back to the page above, not to an old link that only sent it on', async () => {
    await open('/house/prefs');
    expect(screen).toHavePathname('/you/prefs');
    await fireEvent.press(backTo(words('common.section.you')));
    expect(screen).toHavePathname('/you');
  });

  it('goes back to Settings from the Privacy Policy opened there, not to the front door', async () => {
    await open('/you');
    await fireEvent.press(screen.getByRole('link', { name: 'Privacy' }));
    expect(screen).toHavePathname('/privacy');
    await fireEvent.press(backTo(words('common.section.you')));
    expect(screen).toHavePathname('/you');
    expect(screen.getByText('You screen')).toBeOnTheScreen();
  });

  it('goes back to the page above it when nothing opened it: Track record opened from a link goes to Week', async () => {
    await open('/week/record');
    await fireEvent.press(backTo(words('common.section.week')));
    expect(screen).toHavePathname('/week');
  });

  it("takes House's tab back to the top of its stack", async () => {
    await open('/house');
    await fireEvent.press(screen.getByRole('link', { name: 'To the Wall' }));
    expect(screen).toHavePathname('/house/wall');
    await fireEvent.press(screen.getByRole('tab', { name: words('common.section.house') }));
    // The stack pops on the next frame, once every listener has had the press.
    await waitFor(() => expect(screen).toHavePathname('/house'));
    expect(screen.getByText('House screen')).toBeOnTheScreen();
  });
});

describe('the sparkles', () => {
  it('open the chat as a page on a phone', async () => {
    (useWindowDimensions as jest.Mock).mockReturnValue({ width: 412, height: 915, scale: 1, fontScale: 1 });
    await open('/week');
    await fireEvent.press(screen.getByTestId('ask-jonz'));
    expect(screen).toHavePathname('/house/describe');
    expect(screen.queryByTestId('ask-panel')).toBeNull();
  });

  it('open and close the chat beside the page on a laptop', async () => {
    (useWindowDimensions as jest.Mock).mockReturnValue({ width: 1440, height: 900, scale: 1, fontScale: 1 });
    await open('/week');
    const look = () => StyleSheet.flatten(screen.getByTestId('ask-jonz').props.style);
    const shut = look();
    await fireEvent.press(screen.getByTestId('ask-jonz'));
    expect(screen).toHavePathname('/week');
    expect(within(screen.getByTestId('ask-panel')).getByText('Chat with Jonz')).toBeOnTheScreen();
    // The open panel is the sign: the sparkles look the same, and say they're expanded.
    expect(screen.getByTestId('ask-jonz')).toBeExpanded();
    expect(look()).toEqual(shut);
    expect(screen.getByText('Week screen')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('ask-close'));
    expect(screen.queryByTestId('ask-panel')).toBeNull();
    // The sparkles close it too.
    await fireEvent.press(screen.getByTestId('ask-jonz'));
    await fireEvent.press(screen.getByTestId('ask-jonz'));
    expect(screen.queryByTestId('ask-panel')).toBeNull();
  });
});

describe('on a laptop', () => {
  beforeEach(() => {
    (useWindowDimensions as jest.Mock).mockReturnValue({ width: 1440, height: 900, scale: 1, fontScale: 1 });
  });
  afterEach(() => foldRail(false));

  it('has a rail with the house above the same four places', async () => {
    await open('/week');
    expect(await screen.findByText('2 housemates')).toBeOnTheScreen();
    expect(screen.getByText('Flat 3')).toBeOnTheScreen();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    expect(screen.getByRole('tab', { name: words('common.section.week') })).toBeSelected();
    await fireEvent.press(screen.getByRole('tab', { name: words('common.section.house') }));
    expect(screen).toHavePathname('/house');
  });

  it('folds the rail to its places\' icons with their names under them, and unfolds it again', async () => {
    await open('/week');
    await screen.findByText('Flat 3');
    await fireEvent.press(screen.getByRole('button', { name: words('common.shell.fold') }));
    // Folded: no house name or search box, the same four places by name, Search as its magnifier.
    expect(screen.queryByText('Flat 3')).toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    expect(screen.getByRole('tab', { name: words('common.section.week') })).toBeSelected();
    expect(screen.getByRole('button', { name: words('common.command.search') })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('tab', { name: words('common.section.house') }));
    expect(screen).toHavePathname('/house');
    await fireEvent.press(screen.getByRole('button', { name: words('common.shell.unfold') }));
    expect(screen.getByText('Flat 3')).toBeOnTheScreen();
  });

  it("counts the disputes waiting for your vote beside Today", async () => {
    (loadHouse as jest.Mock).mockResolvedValue(waitingForPriya());
    await open('/week');
    const today = await screen.findByRole('tab', { name: words('common.shell.tab', { label: words('common.section.today'), toVote: 1 }) });
    expect(within(today).getByTestId('count-badge', { includeHiddenElements: true })).toHaveTextContent('1');
  });

  it("keeps the count over Today's icon with the rail folded, as the phone's tab has it", async () => {
    (loadHouse as jest.Mock).mockResolvedValue(waitingForPriya());
    foldRail(true);
    await open('/week');
    const today = await screen.findByRole('tab', { name: words('common.shell.tab', { label: words('common.section.today'), toVote: 1 }) });
    expect(within(today).getByTestId('count-badge', { includeHiddenElements: true })).toHaveTextContent('1');
    expect(screen.queryByText('Flat 3')).toBeNull();
  });
  it("lists no pages beside House's, so each page under House has its way back", async () => {
    await open('/house/wall');
    await screen.findByText('Wall screen');
    expect(screen.queryByTestId('house-nav')).toBeNull();
    expect(screen.getByTestId('back')).toBeOnTheScreen();
  });

  it('has no rail on the kitchen board', async () => {
    await open('/house/board');
    await screen.findByText('Board screen');
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.queryByText('Flat 3')).toBeNull();
  });

  it('goes back to House from Track record opened on House, as on a phone', async () => {
    await open('/house');
    await fireEvent.press(screen.getByRole('link', { name: 'Track record on House' }));
    expect(screen).toHavePathname('/week/record');
    expect(screen.getByRole('tab', { name: words('common.section.week') })).toBeSelected();
    await fireEvent.press(backTo(words('common.section.house')));
    expect(screen).toHavePathname('/house');
    expect(screen.getByRole('tab', { name: words('common.section.house') })).toBeSelected();
  });

  it('lists nothing beside Today or Week', async () => {
    await open('/week');
    await screen.findByText('Week screen');
    expect(screen.queryByTestId('house-nav')).toBeNull();
  });
});
