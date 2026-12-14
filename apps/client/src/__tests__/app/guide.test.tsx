import { guideFromRows, guideSections, wordsFor, type GuideRow } from '@app/core';
import { screen, within } from 'expo-router/testing-library';
import { useWindowDimensions } from 'react-native';

import { loadHouse } from '@/api/board';
import { readGuide } from '@/api/guide';
import { catchUp } from '@/api/house';
import GuideTopic from '@/app/(house)/house/guide/[topic]';
import Guide from '@/app/(house)/house/guide/index';
import { snapshot } from '@/testing/house';
import { renderPages, untilRead } from '@/testing/pages';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn() }));
jest.mock('@/api/guide', () => ({ readGuide: jest.fn() }));
jest.mock('@/api/supabase', () => ({ supabase: {} }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ session: { user: { id: 'sam' } }, house: { id: 'h1', name: 'The Flat' }, refresh: jest.fn() }),
}));

const PHONE = { width: 390, height: 844, scale: 1, fontScale: 1 };
const LAPTOP = { width: 1440, height: 900, scale: 1, fontScale: 1 };

// The guide as the pages table might hold it: its words are the database's (apps/api/tests/db/guide.test.ts).
const row = (slug: string, topic: string, position: number, more: Partial<GuideRow> = {}): GuideRow => ({
  slug,
  language: 'en',
  title: `The ${slug} page`,
  meta: `What ${slug} covers`,
  topic,
  position,
  shows_for: 'everyone',
  body: `About ${slug}.`,
  ...more,
});
const PAGES = guideFromRows(
  [
    row('today', 'start', 1),
    row('deal', 'how', 2),
    row('stake', 'money', 3, { shows_for: 'housemates', body: 'Everyone stakes <Fact name="stake" /> a month.<When house="unstaked"> Not here.</When>' }),
    row('family', 'family', 4, { shows_for: 'family' }),
  ],
  'en',
);

const ROUTES = { 'house/guide/index': Guide, 'house/guide/[topic]': GuideTopic };

async function open(url: string) {
  await renderPages(ROUTES, url);
  await untilRead(words);
}

beforeEach(() => {
  (useWindowDimensions as jest.Mock).mockReturnValue(PHONE);
  (loadHouse as jest.Mock).mockResolvedValue(snapshot());
  (catchUp as jest.Mock).mockResolvedValue(false);
  jest.mocked(readGuide).mockResolvedValue(PAGES);
});

describe('a house’s guide, /house/guide', () => {
  it('lists the pages this house has, as written, by section, each opening its own page on a phone', async () => {
    await open('/house/guide');
    expect(readGuide).toHaveBeenCalledWith('en');
    expect(screen.getByText(words('door.guide.lead'))).toBeOnTheScreen();
    for (const { label, pages } of guideSections(PAGES, false, words)) {
      expect(screen.getByRole('header', { name: label })).toBeOnTheScreen();
      for (const page of pages) {
        expect(within(screen.getByTestId(`guide-${page.id}`)).getByRole('link')).toHaveProp('href', `/house/guide/${page.id}`);
        expect(screen.getByText(page.meta)).toBeOnTheScreen();
      }
    }
    // A family's page isn't listed in a house of housemates.
    expect(screen.queryByTestId('guide-family')).toBeNull();
  });

  it('tells a page with the house’s own numbers', async () => {
    await open('/house/guide/stake');
    expect(screen.getByRole('header', { name: 'The stake page' })).toBeOnTheScreen();
    expect(screen.getByTestId('guide-words')).toHaveTextContent('Everyone stakes £20 a month.');
  });

  it('opens a page beside the list on a laptop', async () => {
    (useWindowDimensions as jest.Mock).mockReturnValue(LAPTOP);
    await open('/house/guide/deal');
    expect(screen).toHavePathname('/house/guide');
    expect(screen.getByTestId('guide-open')).toHaveTextContent(/The deal page/);
  });

  it('has no page for a topic that isn’t written', async () => {
    jest.mocked(readGuide).mockResolvedValue(PAGES.filter((p) => p.id !== 'deal'));
    await renderPages(ROUTES, '/house/guide/deal');
    expect(await screen.findByRole('header', { name: words('door.notFound.title') })).toBeOnTheScreen();
  });
});
