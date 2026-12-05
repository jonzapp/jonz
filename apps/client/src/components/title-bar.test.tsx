import { Link } from 'expo-router';
import { fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import type { ReactElement } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { AskPanelContext } from '@/hooks/use-ask-jonz';

import { TourContext, type TourControls } from './tour/tour-context';
import { MoreButton, TitleBar } from './title-bar';
import { wordsFor } from '@app/core';

const words = wordsFor('en', 'housemates');

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 390, height: 844, scale: 1, fontScale: 1 })),
}));

const more = jest.fn();
const chats = jest.fn();
const toChat = jest.fn();

const routes = {
  'house/index': () => (
    <View>
      <TitleBar title="Flat 3" right={<MoreButton onPress={more} />} />
      <Link href="/house/wall">To the Wall</Link>
    </View>
  ),
  'house/wall': () => <TitleBar title="The Wall" back="/house" />,
  today: () => <TitleBar title="Today" ask />,
  week: () => <TitleBar title="This week" right={<MoreButton onPress={more} />} ask />,
  ask: () => <TitleBar title="Ask Jonz" lead={<MoreButton onPress={chats} testID="chats" />} right={<MoreButton onPress={more} />} />,
  chats: () => <TitleBar title="Your chats" onBack={toChat} backLabel="Ask Jonz" />,
  panel: () => <TitleBar title="Ask Jonz" right={<MoreButton onPress={more} />} end={<MoreButton onPress={more} testID="close" />} />,
};

it("is the screen's one heading", async () => {
  await renderRouter(routes, { initialUrl: '/today' });
  const bar = within(screen.getByTestId('title-bar'));
  expect(bar.getAllByRole('header')).toHaveLength(1);
  expect(bar.getByRole('header', { name: 'Today' })).toBeOnTheScreen();
  expect(bar.queryByRole('button', { name: words('common.shell.back') })).toBeNull();
});

it('never cuts a title off: one too long for its line goes smaller on its one line, and back when there is room', async () => {
  await renderRouter(routes, { initialUrl: '/week' });
  const title = screen.getByRole('header', { name: 'This week' });
  expect(title).toHaveProp('numberOfLines', 1);
  // Beside three buttons at 320, it's measured once at its own width, unseen, then the measure goes.
  await fireEvent(screen.getByTestId('title-room'), 'layout', { nativeEvent: { layout: { width: 132, height: 36 } } });
  await fireEvent(screen.getByTestId('title-measure', { includeHiddenElements: true }), 'layout', { nativeEvent: { layout: { width: 165, height: 32 } } });
  expect(screen.queryByTestId('title-measure', { includeHiddenElements: true })).toBeNull();
  expect(screen.getAllByText('This week')).toHaveLength(1);
  // 165 at 28 is about 130 at 22, still too wide for 132 with its spare: 21 fills it, on one line.
  expect(title).toHaveProp('numberOfLines', 1);
  expect(title).toHaveStyle({ fontSize: 21 });
  // Turned to a laptop's width, it fits on one line at its own size again.
  await fireEvent(screen.getByTestId('title-room'), 'layout', { nativeEvent: { layout: { width: 600, height: 36 } } });
  expect(title).toHaveProp('numberOfLines', 1);
  expect(title).toHaveStyle({ fontSize: 28 });
});

it("keeps the sparkles at the edge on every tab, with the screen's menu inside them", async () => {
  for (const initialUrl of ['/today', '/week']) {
    await renderRouter(routes, { initialUrl });
    const bar = within(screen.getByTestId('title-bar'));
    expect(bar.getByLabelText(words('ask.draft.open'))).toBeOnTheScreen();
    // The sparkles come last, at the edge, wherever there's a menu too.
    const right = bar.getAllByTestId(/^(more|ask-jonz)$/).map((b) => b.props.testID);
    expect(right.at(-1)).toBe('ask-jonz');
  }
  expect(within(screen.getByTestId('title-bar')).getAllByTestId(/^(more|ask-jonz)$/)).toHaveLength(2);
});

it('keeps Help and the sparkles their icons alone on a laptop and a phone, named for a screen reader', async () => {
  const tours = { start: jest.fn(), openHelp: jest.fn(), running: false, dismissOffer: jest.fn() } as unknown as TourControls;
  const page = {
    today: () => (
      <TourContext.Provider value={tours}>
        <TitleBar title="Today" ask />
      </TourContext.Provider>
    ),
  };
  for (const width of [1440, 390]) {
    (useWindowDimensions as jest.Mock).mockReturnValue({ width, height: 900, scale: 1, fontScale: 1 });
    await renderRouter(page, { initialUrl: '/today' });
    expect(screen.getByLabelText(words('ask.draft.open'))).toBeOnTheScreen();
    expect(screen.getByTestId('ask-jonz')).not.toHaveTextContent(words('ask.draft.open'));
    expect(screen.getByLabelText(words('door.tour.open'))).toBeOnTheScreen();
    expect(screen.getByTestId('help-button')).not.toHaveTextContent(words('door.tour.open'));
  }
  (useWindowDimensions as jest.Mock).mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
});

it('steps a title a size smaller on one line where that fits, so the bar keeps its height', async () => {
  await renderRouter(routes, { initialUrl: '/week' });
  const title = screen.getByRole('header', { name: 'This week' });
  // 165 wide at its own size is about 130 a step smaller: it fits a room of 140 on one line.
  await fireEvent(screen.getByTestId('title-room'), 'layout', { nativeEvent: { layout: { width: 140, height: 36 } } });
  await fireEvent(screen.getByTestId('title-measure', { includeHiddenElements: true }), 'layout', { nativeEvent: { layout: { width: 165, height: 32 } } });
  expect(title).toHaveProp('numberOfLines', 1);
  expect(title).toHaveStyle({ fontSize: 22 });
});

it('fits a word too long for its line even a step smaller, whole and smaller still, never broken', async () => {
  await renderRouter({ prefs: () => <TitleBar title="Preferences" back="/you" /> }, { initialUrl: '/prefs' });
  const title = screen.getByRole('header', { name: 'Preferences' });
  // 220 wide at 28 is about 173 at 22, too wide for 140: 17 fits it.
  await fireEvent(screen.getByTestId('title-room'), 'layout', { nativeEvent: { layout: { width: 140, height: 36 } } });
  await fireEvent(screen.getByTestId('title-measure', { includeHiddenElements: true }), 'layout', { nativeEvent: { layout: { width: 220, height: 32 } } });
  expect(title).toHaveProp('numberOfLines', 1);
  expect(title).toHaveStyle({ fontSize: 17 });
});

it('takes two small lines inside the bar for a title too long for one line at 17, its longest word whole', async () => {
  await renderRouter({ long: () => <TitleBar title="Floors vacuuming" back="/house" /> }, { initialUrl: '/long' });
  const title = screen.getByRole('header', { name: 'Floors vacuuming' });
  await fireEvent(screen.getByTestId('title-room'), 'layout', { nativeEvent: { layout: { width: 140, height: 36 } } });
  await fireEvent(screen.getByTestId('title-measure', { includeHiddenElements: true }), 'layout', { nativeEvent: { layout: { width: 300, height: 32 } } });
  await fireEvent(screen.getByTestId('title-measure-word', { includeHiddenElements: true }), 'layout', { nativeEvent: { layout: { width: 200, height: 32 } } });
  // 300 at 28 needs 12 to fit 140 on one line, under 17: two lines of 16 (19 apart, so both fit the bar's 52).
  expect(title).toHaveProp('numberOfLines', 2);
  expect(title).toHaveStyle({ fontSize: 16, lineHeight: 19 });
  // VACUUMING alone is 200 at 28: in a room of 100 even 16 is too wide for it, so both lines go to 13.
  await fireEvent(screen.getByTestId('title-room'), 'layout', { nativeEvent: { layout: { width: 100, height: 36 } } });
  expect(title).toHaveProp('numberOfLines', 2);
  expect(title).toHaveStyle({ fontSize: 13 });
  expect(screen.queryByTestId('title-measure-word', { includeHiddenElements: true })).toBeNull();
});

describe('every page in a house', () => {
  const tours = { start: jest.fn(), openHelp: jest.fn(), running: false, dismissOffer: jest.fn() } as unknown as TourControls;
  const house = (canAsk: boolean, bar: () => ReactElement) => ({
    page: () => (
      <AskPanelContext.Provider value={{ open: false, setOpen: jest.fn(), canAsk }}>
        <TourContext.Provider value={tours}>{bar()}</TourContext.Provider>
      </AskPanelContext.Provider>
    ),
  });
  const tools = () => within(screen.getByTestId('bar-tools')).getAllByTestId(/^(help-button|ask-jonz|close)$/).map((b) => b.props.testID);

  it('carries Help and the sparkles, a pushed page as much as a tab', async () => {
    await renderRouter(house(true, () => <TitleBar title="Preferences" back="/you" backLabel="Settings" />), { initialUrl: '/page' });
    expect(tools()).toEqual(['help-button', 'ask-jonz']);
  });

  it('carries Help alone for someone who may not use the chat', async () => {
    await renderRouter(house(false, () => <TitleBar title="Settings" />), { initialUrl: '/page' });
    expect(tools()).toEqual(['help-button']);
  });

  it("leaves the sparkles off the chat's own bars: its page and the panel, with Close at the edge", async () => {
    await renderRouter(house(true, () => <TitleBar title="Ask Jonz" ask={false} back="/house" />), { initialUrl: '/page' });
    expect(tools()).toEqual(['help-button']);
    await renderRouter(house(true, () => <TitleBar title="Ask Jonz" docked end={<MoreButton onPress={more} testID="close" />} />), { initialUrl: '/page' });
    expect(tools()).toEqual(['help-button', 'close']);
  });

  it("keeps an unseen Title for a screen reader only, as the chat's bar does", async () => {
    await renderRouter(house(true, () => <TitleBar title="Ask Jonz" unseen ask={false} />), { initialUrl: '/page' });
    expect(screen.getByRole('header', { name: 'Ask Jonz' })).toBeOnTheScreen();
    expect(screen.queryByTestId('title-room')).toBeNull();
  });
});

it("holds its buttons in one group at the edge, the screen's own first", async () => {
  await renderRouter(routes, { initialUrl: '/week' });
  const tools = within(screen.getByTestId('bar-tools'));
  expect(tools.getAllByTestId(/^(more|ask-jonz)$/).map((b) => b.props.testID)).toEqual(['more', 'ask-jonz']);
});

it('has no group on a pushed page with nothing to show', async () => {
  await renderRouter(routes, { initialUrl: '/house/wall' });
  expect(screen.queryByTestId('bar-tools')).toBeNull();
});

it('carries the screen menu', async () => {
  await renderRouter(routes, { initialUrl: '/house' });
  await fireEvent.press(screen.getByRole('button', { name: words('common.shell.more') }));
  expect(more).toHaveBeenCalledTimes(1);
});

it('goes back where you came from', async () => {
  await renderRouter(routes, { initialUrl: '/house' });
  await fireEvent.press(screen.getByRole('link', { name: 'To the Wall' }));
  expect(screen).toHavePathname('/house/wall');
  await fireEvent.press(screen.getByRole('button', { name: words('common.shell.back') }));
  expect(screen).toHavePathname('/house');
});

it('goes to its fallback from a page opened cold', async () => {
  await renderRouter(routes, { initialUrl: '/house/wall' });
  await fireEvent.press(screen.getByRole('button', { name: words('common.shell.back') }));
  expect(screen).toHavePathname('/house');
  expect(screen.getByText('Flat 3')).toBeOnTheScreen();
});

it('puts back at the leading edge, a chevron named for where it goes, in the one line every bar has', async () => {
  await renderRouter(
    { 'house/stake': () => <TitleBar title="The Stake" back="/house" backLabel={words('common.section.house')} /> },
    { initialUrl: '/house/stake' },
  );
  const bar = within(screen.getByTestId('title-bar'));
  const lead = within(screen.getByTestId('bar-lead'));
  const back = lead.getByRole('button', { name: words('common.shell.backTo', { place: words('common.section.house') }) });
  expect(back).toBeOnTheScreen();
  // A chevron alone: the place is said to a screen reader, not shown.
  expect(bar.queryByText(words('common.section.house'))).toBeNull();
  expect(bar.getAllByRole('header')).toHaveLength(1);
  expect(bar.getByRole('header', { name: 'The Stake' })).toBeOnTheScreen();
});

it("puts back first and a page's own leading button after it", async () => {
  await renderRouter(
    { ask: () => <TitleBar title="Ask Jonz" unseen back="/house" backLabel="House" lead={<MoreButton onPress={chats} testID="chats" />} /> },
    { initialUrl: '/ask' },
  );
  const lead = within(screen.getByTestId('bar-lead'));
  expect(lead.getAllByTestId(/^(back|chats)$/).map((b) => b.props.testID)).toEqual(['back', 'chats']);
});

it('puts a leading button before the Title, as chat apps put Your chats', async () => {
  await renderRouter(routes, { initialUrl: '/ask' });
  expect(within(screen.getByTestId('bar-lead')).getByTestId('chats')).toBeOnTheScreen();
  expect(within(screen.getByTestId('bar-tools')).queryByTestId('chats')).toBeNull();
  await fireEvent.press(screen.getByTestId('chats'));
  expect(chats).toHaveBeenCalledTimes(1);
});

it('goes back without leaving the page when given onBack', async () => {
  await renderRouter(routes, { initialUrl: '/chats' });
  await fireEvent.press(screen.getByRole('button', { name: words('common.shell.backTo', { place: 'Ask Jonz' }) }));
  expect(toChat).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId('bar-tools')).toBeNull();
});

it("puts a panel's Close last, at the edge, after the screen's own button and Help", async () => {
  await renderRouter(routes, { initialUrl: '/panel' });
  const tools = within(screen.getByTestId('bar-tools'));
  expect(tools.getAllByTestId(/^(more|help-button|close)$/).map((b) => b.props.testID).at(-1)).toBe('close');
  expect(tools.getAllByTestId(/^(more|close)$/).map((b) => b.props.testID)).toEqual(['more', 'close']);
});
