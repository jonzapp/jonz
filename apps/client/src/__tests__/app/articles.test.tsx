import { ARTICLE_SLUGS, articleGroups, articlePath, articles, chartSlug, wordsFor } from '@app/core';
import { fireEvent, within } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import { useWindowDimensions } from 'react-native';

import ArticlePage from '@/app/articles/[slug]';
import Articles from '@/app/articles/index';
import { useMembership } from '@/hooks/use-membership';

const words = wordsFor('en', 'housemates');
const all = articles(words);
const first = all[0]!;

jest.mock('@/hooks/use-membership', () => ({ useMembership: jest.fn() }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));

const PHONE = { width: 390, height: 844, scale: 1, fontScale: 1 };
const LAPTOP = { width: 1440, height: 900, scale: 1, fontScale: 1 };

const ROUTES = { 'articles/index': Articles, 'articles/[slug]': ArticlePage };

beforeEach(() => {
  (useWindowDimensions as jest.Mock).mockReturnValue(PHONE);
  jest.mocked(useMembership).mockReturnValue({ session: null, house: null } as unknown as ReturnType<typeof useMembership>);
});

describe('the articles, jonz.app/articles', () => {
  it('lists every article by group, each a short name and line opening its own page on a phone', async () => {
    await renderRouter(ROUTES, { initialUrl: '/articles' });
    expect(screen.getByRole('header', { name: words('door.articles.title') })).toBeOnTheScreen();
    expect(screen.getByText(words('door.articles.lead'))).toBeOnTheScreen();
    for (const { label, articles: list } of articleGroups(words)) {
      expect(screen.getByRole('header', { name: label })).toBeOnTheScreen();
      for (const article of list) {
        const row = screen.getByTestId(`article-${article.slug}`);
        expect(row).toHaveTextContent(new RegExp(article.name));
        expect(within(row).getByRole('link')).toHaveProp('href', articlePath(article.slug));
      }
    }
    expect(screen.queryByTestId('article-words')).toBeNull();
  });

  it('reads an article on its own page on a phone: its title over the words, back to the list', async () => {
    await renderRouter(ROUTES, { initialUrl: articlePath(ARTICLE_SLUGS.bins) });
    const bins = all.find((a) => a.slug === ARTICLE_SLUGS.bins)!;
    expect(screen.getByRole('header', { name: bins.title })).toBeOnTheScreen();
    expect(screen.getByTestId('article-words')).toHaveTextContent(new RegExp(bins.updated));
    for (const { heading } of bins.sections) expect(screen.getByRole('header', { name: heading })).toBeOnTheScreen();
    expect(screen.queryByTestId(`article-${first.slug}`)).toBeNull();
  });

  it('draws a chore chart as a table', async () => {
    await renderRouter(ROUTES, { initialUrl: articlePath(chartSlug(4)) });
    expect(screen.getAllByTestId('reply-table').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByTestId('article-words')).toHaveTextContent(/Alex/);
  });

  it('opens the first article beside the list on a laptop, and the one you click at its own address', async () => {
    (useWindowDimensions as jest.Mock).mockReturnValue(LAPTOP);
    await renderRouter(ROUTES, { initialUrl: '/articles' });
    expect(screen.getByTestId('article-open')).toHaveTextContent(new RegExp(first.title));
    const compare = all.find((a) => a.slug === ARTICLE_SLUGS.compare)!;
    await fireEvent.press(screen.getByTestId(`article-${compare.slug}`));
    expect(screen).toHavePathname(articlePath(compare.slug));
    expect(screen.getByTestId('article-open')).toHaveTextContent(new RegExp(compare.title));
  });

  it('lands a link to an article on a laptop on the list with it open, keeping its address', async () => {
    (useWindowDimensions as jest.Mock).mockReturnValue(LAPTOP);
    await renderRouter(ROUTES, { initialUrl: articlePath(ARTICLE_SLUGS.money) });
    expect(screen).toHavePathname(articlePath(ARTICLE_SLUGS.money));
    expect(screen.getByTestId(`article-${first.slug}`)).toBeOnTheScreen();
    expect(screen.getByTestId('article-open')).toHaveTextContent(/Putting money on chores|money/);
    await fireEvent.press(screen.getByTestId(`article-${ARTICLE_SLUGS.away}`));
    expect(screen).toHavePathname(articlePath(ARTICLE_SLUGS.away));
  });

  it('has no page for an article it doesn’t have', async () => {
    await renderRouter(ROUTES, { initialUrl: '/articles/no-such-article' });
    expect(screen.getByRole('header', { name: words('door.notFound.title') })).toBeOnTheScreen();
  });
});
