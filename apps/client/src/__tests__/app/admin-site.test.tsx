import { OWNER_PERMISSION_NAMES, wordsFor, type OwnerArticle, type OwnerArticleRow } from '@app/core';
import { QueryClientProvider } from '@tanstack/react-query';
import { Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { useWindowDimensions } from 'react-native';

import { articlesCount, articlesPage, deleteArticle, openOnSite, ownerArticle, previewArticle, saveArticle } from '@/api/articles';
import { ownerStatus } from '@/api/owner';
import AdminLayout from '@/app/admin/_layout';
import ArticlePage from '@/app/admin/site/articles/[id]';
import NewArticlePage from '@/app/admin/site/articles/new';
import SitePage from '@/app/admin/site/index';
import { LookProvider } from '@/hooks/look';
import { useFollowPages } from '@/hooks/use-back';
import { testQueryClient } from '@/testing/query';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/owner', () => ({ ownerStatus: jest.fn() }));
jest.mock('@/api/articles', () => ({
  ...jest.requireActual<typeof import('@/api/articles')>('@/api/articles'),
  articlesPage: jest.fn(),
  articlesCount: jest.fn(),
  ownerArticle: jest.fn(),
  saveArticle: jest.fn(),
  deleteArticle: jest.fn(),
  previewArticle: jest.fn(),
  openOnSite: jest.fn(),
}));
jest.mock('@/api/site', () => ({
  ...jest.requireActual<typeof import('@/api/site')>('@/api/site'),
  siteSettings: jest.fn(async () => ({ settings: {}, updatedAt: null })),
}));
jest.mock('@/api/supabase', () => ({ supabase: {} }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ session: { user: { id: 'owner' } }, house: null, refresh: jest.fn() }),
}));

const PHONE = { width: 390, height: 844, scale: 3, fontScale: 1 };
const LAPTOP = { width: 1440, height: 900, scale: 2, fontScale: 1 };

const ROW: OwnerArticleRow = {
  id: 'a1',
  slug: 'split-chores-fairly-with-housemates',
  title: 'How to split chores fairly with housemates',
  name: 'Split chores fairly',
  meta: 'Five steps for any shared house',
  topic: 'sharing',
  state: 'published',
  writtenOn: '2026-11-01',
  updatedAt: '2026-11-10T09:00:00Z',
};
const DRAFT_ROW: OwnerArticleRow = { ...ROW, id: 'a2', slug: 'split-the-bills', title: 'How to split the bills', name: 'Splitting the bills', state: 'draft' };
const article = (row: OwnerArticleRow, more: Partial<OwnerArticle> = {}): OwnerArticle => ({
  ...row,
  oldSlugs: [],
  about: 'A plain answer for a shared house.',
  body: '## The short answer\n\nTake turns.',
  showsUpdated: false,
  ...more,
});

/** The app's root as it is for back: it follows which page opened which. */
function Root() {
  useFollowPages();
  return <Slot />;
}

async function open(url: string) {
  const client = testQueryClient();
  await renderRouter(
    {
      _layout: () => (
        <QueryClientProvider client={client}>
          <LookProvider>
            <Root />
          </LookProvider>
        </QueryClientProvider>
      ),
      'admin/_layout': AdminLayout,
      'admin/site/index': SitePage,
      'admin/site/articles/new': NewArticlePage,
      'admin/site/articles/[id]': ArticlePage,
    },
    { initialUrl: url },
  );
}

const may = (permissions = [...OWNER_PERMISSION_NAMES]) => jest.mocked(ownerStatus).mockResolvedValue({ owner: true, mfa: true, role: 'owner', permissions });

beforeEach(() => {
  jest.clearAllMocks();
  (useWindowDimensions as jest.Mock).mockReturnValue(PHONE);
  may();
  jest.mocked(articlesPage).mockResolvedValue({ items: [ROW, DRAFT_ROW], more: false, next: null });
  jest.mocked(articlesCount).mockResolvedValue(2);
  jest.mocked(ownerArticle).mockImplementation(async (id) => (id === 'a1' ? article(ROW) : id === 'a2' ? article(DRAFT_ROW) : null));
  jest.mocked(saveArticle).mockResolvedValue('a9');
  jest.mocked(deleteArticle).mockResolvedValue();
  jest.mocked(previewArticle).mockResolvedValue('/articles/preview/p1');
});

describe('the Site page', () => {
  it('lists every article, a draft marked as one, under New article and a way to the site', async () => {
    await open('/admin/site');
    expect(await screen.findByTestId('article-row-split-the-bills')).toHaveTextContent(/Draft/);
    expect(screen.getByTestId(`article-row-${ROW.slug}`)).not.toHaveTextContent(/Published/);
    expect(screen.getByTestId('article-new')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('site-open'));
    expect(openOnSite).toHaveBeenCalledWith('/articles');
  });

  it("gives support the list, with nothing to write", async () => {
    may(['admin:read', 'reports:write']);
    await open('/admin/site');
    expect(await screen.findByTestId('article-row-split-the-bills')).toBeTruthy();
    expect(screen.queryByTestId('article-new')).toBeNull();
  });
});

describe('a new article', () => {
  it('takes its address from its title, says what is missing, and once saved opens in place of the form', async () => {
    await open('/admin/site');
    await fireEvent.press(await screen.findByTestId('article-new'));
    await fireEvent.changeText(await screen.findByTestId('article-title'), 'How do we split the bills?');
    await fireEvent.press(screen.getByTestId('article-save'));
    expect(screen.getAllByTestId('article-problem').map((p) => p.props.children)).toBeTruthy();
    expect(screen.getByText('Give it a short name, on Sharing.')).toBeTruthy();
    expect(saveArticle).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('radio', { name: words('admin.article.tab.sharing') }));
    await fireEvent.changeText(screen.getByTestId('article-name'), 'Splitting the bills');
    await fireEvent.changeText(screen.getByTestId('article-meta'), 'Who pays what');
    await fireEvent.changeText(screen.getByTestId('article-about'), 'A plain answer.');
    await fireEvent.press(screen.getByTestId('article-save'));
    await waitFor(() =>
      expect(saveArticle).toHaveBeenCalledWith(null, expect.objectContaining({ slug: 'how-do-we-split-the-bills', name: 'Splitting the bills', state: 'draft', writtenOn: '2026-11-11' })),
    );
    expect(await screen.findByTestId('admin-article')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: words('common.shell.backTo', { place: words('admin.site.page') }) }));
    await waitFor(() => expect(screen.queryByTestId('admin-article-new', { includeHiddenElements: true })).toBeNull());
  });
});

describe('an article', () => {
  it("won't publish words the house doesn't use, and says which", async () => {
    jest.mocked(ownerArticle).mockResolvedValue(article(DRAFT_ROW, { body: '## The short answer\n\nUse a chore app!' }));
    await open('/admin/site/articles/a2');
    await fireEvent.press(await screen.findByTestId('article-publish'));
    expect(screen.getByText('Says "chore app".')).toBeTruthy();
    expect(screen.getByText('Has an exclamation mark.')).toBeTruthy();
    expect(saveArticle).not.toHaveBeenCalled();
  });

  it('publishes a draft whole, and a published one only takes changes or comes off the site', async () => {
    await open('/admin/site/articles/a2');
    await fireEvent.press(await screen.findByTestId('article-publish'));
    await waitFor(() => expect(saveArticle).toHaveBeenCalledWith('a2', expect.objectContaining({ slug: 'split-the-bills', state: 'published' })));
  });

  it('comes off the site from Settings when published', async () => {
    await open('/admin/site/articles/a1');
    expect(await screen.findByRole('button', { name: words('admin.article.publishChanges') })).toBeTruthy();
    expect(screen.queryByTestId('article-save')).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: words('admin.article.tab.settings') }));
    expect(screen.queryByTestId('article-delete')).toBeNull();
    await fireEvent.press(screen.getByTestId('article-take-off'));
    await waitFor(() => expect(saveArticle).toHaveBeenCalledWith('a1', expect.objectContaining({ state: 'archived' })));
  });

  it('deletes a draft after Are you sure, and goes back to the list', async () => {
    await open('/admin/site/articles/a2');
    await fireEvent.press(await screen.findByRole('radio', { name: words('admin.article.tab.settings') }));
    await fireEvent.press(screen.getByTestId('article-delete'));
    await fireEvent.press(await screen.findByTestId('confirm'));
    await waitFor(() => expect(deleteArticle).toHaveBeenCalledWith('a2'));
    expect(await screen.findByTestId('admin-site')).toBeTruthy();
  });

  it('puts in a block where the cursor is', async () => {
    jest.mocked(ownerArticle).mockResolvedValue(article(DRAFT_ROW, { body: 'One. Two.' }));
    await open('/admin/site/articles/a2');
    const body = await screen.findByTestId('article-body');
    await fireEvent(body, 'selectionChange', { nativeEvent: { selection: { start: 4, end: 4 } } });
    await fireEvent.press(screen.getByTestId('article-add-fact'));
    expect(screen.getByTestId('article-body').props.value).toBe('One.<Fact name="stake" /> Two.');
  });
});

describe('an article on a laptop', () => {
  it('keeps a preview of what is typed once the words rest, for the site to draw beside it', async () => {
    (useWindowDimensions as jest.Mock).mockReturnValue(LAPTOP);
    jest.useFakeTimers();
    try {
      await open('/admin/site/articles/a2');
      await fireEvent.changeText(await screen.findByTestId('article-title'), 'How to split the bills fairly');
      expect(previewArticle).not.toHaveBeenCalled();
      await act(async () => {
        jest.advanceTimersByTime(1300);
      });
      expect(previewArticle).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'How to split the bills fairly', slug: 'split-the-bills', writtenOn: '2026-11-01', updatedOn: null }));
      expect(await screen.findByTestId('article-open-preview')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
});
