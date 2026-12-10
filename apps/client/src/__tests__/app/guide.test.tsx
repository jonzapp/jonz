import { guideSections, guideTopic, wordsFor } from '@app/core';
import { within } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import { Text, useWindowDimensions } from 'react-native';

import OpenGuideTopic from '@/app/guide/[topic]';
import OpenGuide from '@/app/guide/index';
import { useMembership } from '@/hooks/use-membership';

const words = wordsFor('en', 'housemates');

jest.mock('@/hooks/use-membership', () => ({ useMembership: jest.fn() }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));

const PHONE = { width: 390, height: 844, scale: 1, fontScale: 1 };
const LAPTOP = { width: 1440, height: 900, scale: 1, fontScale: 1 };

const ROUTES = {
  'guide/index': OpenGuide,
  'guide/[topic]': OpenGuideTopic,
  'house/guide/index': () => <Text>The house’s guide</Text>,
  'house/guide/[topic]': () => <Text>The house’s topic</Text>,
};

const signedOut = () => jest.mocked(useMembership).mockReturnValue({ session: null, house: null } as unknown as ReturnType<typeof useMembership>);
const housed = () =>
  jest.mocked(useMembership).mockReturnValue({ session: { user: { id: 'sam' } }, house: { id: 'h1' } } as unknown as ReturnType<typeof useMembership>);

beforeEach(() => {
  (useWindowDimensions as jest.Mock).mockReturnValue(PHONE);
  signedOut();
});

describe('the open guide, jonz.app/guide', () => {
  it('lists every topic a house of housemates has, by section, each opening its own page on a phone', async () => {
    await renderRouter(ROUTES, { initialUrl: '/guide' });
    expect(screen.getByRole('header', { name: words('door.guide.title') })).toBeOnTheScreen();
    expect(screen.getByText(words('door.guide.openLead'))).toBeOnTheScreen();
    for (const { label, topics } of guideSections(false, words)) {
      expect(screen.getByRole('header', { name: label })).toBeOnTheScreen();
      for (const topic of topics) expect(within(screen.getByTestId(`guide-${topic}`)).getByRole('link')).toHaveProp('href', `/guide/${topic}`);
    }
    // Nothing to ask without a house.
    expect(screen.queryByTestId('guide-ask')).toBeNull();
  });

  it('tells a topic with a new house’s numbers', async () => {
    await renderRouter(ROUTES, { initialUrl: '/guide/stake' });
    expect(screen.getByRole('header', { name: guideTopic('stake', words).title })).toBeOnTheScreen();
    expect(screen.getByTestId('guide-words')).toHaveTextContent(/stakes \$20 a month/);
  });

  it('opens a topic beside the list on a laptop', async () => {
    (useWindowDimensions as jest.Mock).mockReturnValue(LAPTOP);
    await renderRouter(ROUTES, { initialUrl: '/guide/deal' });
    expect(screen).toHavePathname('/guide');
    expect(screen.getByTestId('guide-open')).toHaveTextContent(new RegExp(guideTopic('deal', words).title));
  });

  it('has no page for a topic it doesn’t have', async () => {
    await renderRouter(ROUTES, { initialUrl: '/guide/family' });
    expect(screen.getByRole('header', { name: words('door.notFound.title') })).toBeOnTheScreen();
  });

  it('sends someone in a house to their house’s own guide, with its numbers', async () => {
    housed();
    await renderRouter(ROUTES, { initialUrl: '/guide' });
    expect(screen).toHavePathname('/house/guide');
    expect(screen.getByText('The house’s guide')).toBeOnTheScreen();
  });

  it('and to the same topic in it', async () => {
    housed();
    await renderRouter(ROUTES, { initialUrl: '/guide/points' });
    expect(screen).toHavePathname('/house/guide/points');
  });
});
