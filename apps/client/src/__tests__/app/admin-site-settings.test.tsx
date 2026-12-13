import { OWNER_PERMISSION_NAMES, wordsFor, type OwnerArticleRow, type OwnerPictureRow } from '@app/core';
import { QueryClientProvider } from '@tanstack/react-query';
import { Slot } from 'expo-router';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { useWindowDimensions } from 'react-native';

import { articlesCount, articlesPage } from '@/api/articles';
import { ownerStatus } from '@/api/owner';
import { addPicture, deletePicture, pickPictures, picturesCount, picturesPage, savePicture, saveSiteSettings, siteSettings } from '@/api/site';
import AdminLayout from '@/app/admin/_layout';
import SitePage from '@/app/admin/site/index';
import PicturePage from '@/app/admin/site/pictures/[id]';
import PicturesPage from '@/app/admin/site/pictures/index';
import SiteSettingsPage from '@/app/admin/site/settings';
import { LookProvider } from '@/hooks/look';
import { useFollowPages } from '@/hooks/use-back';
import { testQueryClient } from '@/testing/query';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/owner', () => ({ ownerStatus: jest.fn() }));
jest.mock('@/api/articles', () => ({
  ...jest.requireActual<typeof import('@/api/articles')>('@/api/articles'),
  articlesPage: jest.fn(),
  articlesCount: jest.fn(),
  openOnSite: jest.fn(),
}));
jest.mock('@/api/site', () => ({
  ...jest.requireActual<typeof import('@/api/site')>('@/api/site'),
  picturesPage: jest.fn(),
  picturesCount: jest.fn(),
  pickPictures: jest.fn(),
  addPicture: jest.fn(),
  savePicture: jest.fn(),
  deletePicture: jest.fn(),
  siteSettings: jest.fn(),
  saveSiteSettings: jest.fn(),
}));
jest.mock('@/api/base', () => ({ ...jest.requireActual<typeof import('@/api/base')>('@/api/base'), apiBase: () => '' }));
jest.mock('@/api/supabase', () => ({ supabase: {} }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ session: { user: { id: 'owner' } }, house: null, refresh: jest.fn() }),
}));

const PHONE = { width: 390, height: 844, scale: 3, fontScale: 1 };
const LAPTOP = { width: 1440, height: 900, scale: 2, fontScale: 1 };

const TODAY_PICTURE: OwnerPictureRow = {
  id: '7f1c8a52-3b9e-4d2a-9c11-0a5e6f7d8b90',
  path: '7f1c8a52-3b9e-4d2a-9c11-0a5e6f7d8b91.png',
  name: 'today on a phone',
  alt: 'Today on a phone: two Johns done',
  width: 1080,
  height: 2340,
  bytes: 640 * 1024,
  uses: [{ kind: 'door', slot: 'hero' }, { kind: 'article', id: 'a1', title: 'How to split chores fairly with housemates', slug: 'split-chores-fairly-with-housemates', state: 'published' }],
  createdAt: '2026-11-10T09:00:00Z',
  updatedAt: '2026-11-10T09:00:00Z',
};
const SPARE: OwnerPictureRow = { ...TODAY_PICTURE, id: '0b6e2f8c-1d3a-4e5b-8f7a-9c0d1e2f3a4b', path: '0b6e2f8c-1d3a-4e5b-8f7a-9c0d1e2f3a4c.jpg', name: 'old kitchen', alt: '', uses: [] };
const ARTICLE: OwnerArticleRow = {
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
      'admin/site/settings': SiteSettingsPage,
      'admin/site/pictures/index': PicturesPage,
      'admin/site/pictures/[id]': PicturePage,
    },
    { initialUrl: url },
  );
}

const may = (permissions = [...OWNER_PERMISSION_NAMES]) => jest.mocked(ownerStatus).mockResolvedValue({ owner: true, mfa: true, role: 'owner', permissions });

beforeEach(() => {
  jest.clearAllMocks();
  (useWindowDimensions as jest.Mock).mockReturnValue(PHONE);
  may();
  jest.mocked(articlesPage).mockResolvedValue({ items: [ARTICLE], more: false, next: null });
  jest.mocked(articlesCount).mockResolvedValue(1);
  jest.mocked(picturesPage).mockResolvedValue({ items: [TODAY_PICTURE, SPARE], more: false, next: null });
  jest.mocked(picturesCount).mockResolvedValue(2);
  jest.mocked(siteSettings).mockResolvedValue({ settings: { door: { en: { headline: 'Fair shares, every week.' } } }, updatedAt: '2026-11-10T09:00:00Z' });
  jest.mocked(saveSiteSettings).mockResolvedValue();
  jest.mocked(savePicture).mockResolvedValue();
  jest.mocked(deletePicture).mockResolvedValue();
});

describe('the Site page', () => {
  it('opens Site settings and Pictures', async () => {
    await open('/admin/site');
    expect(await screen.findByTestId('site-settings')).toHaveTextContent(new RegExp(words('admin.site.settings')));
    await fireEvent.press(screen.getByRole('link', { name: new RegExp(words('admin.site.pictures')) }));
    expect(await screen.findByTestId('admin-pictures')).toBeTruthy();
  });
});

describe('Pictures', () => {
  it('lists every picture with where it shows, and a phone opens one as its own page with its line to copy', async () => {
    await open('/admin/site/pictures');
    expect(await screen.findByTestId(`picture-row-${TODAY_PICTURE.id}`)).toHaveTextContent(/On 2 pages, 640 KB/);
    expect(screen.getByTestId(`picture-row-${SPARE.id}`)).toHaveTextContent(/Not used/);
    await fireEvent.press(screen.getByTestId(`picture-row-${TODAY_PICTURE.id}`));
    expect(await screen.findByTestId('admin-picture')).toBeTruthy();
    expect(screen.getByTestId('picture-figure')).toHaveTextContent(`<Figure picture="${TODAY_PICTURE.id}" caption="" />`, { exact: false });
    expect(screen.getByTestId('picture-uses')).toHaveTextContent(/Beside the headline/);
    expect(screen.queryByTestId('picture-delete')).toBeNull();

    await fireEvent.changeText(screen.getByTestId('picture-alt'), 'Today on a phone');
    await fireEvent.press(screen.getByTestId('picture-save'));
    await waitFor(() => expect(savePicture).toHaveBeenCalledWith(TODAY_PICTURE, { name: TODAY_PICTURE.name, alt: 'Today on a phone', file: null }));
    expect(await screen.findByTestId('admin-pictures')).toBeTruthy();
  });

  it('deletes a picture nothing shows, after Are you sure, beside the list on a laptop', async () => {
    (useWindowDimensions as jest.Mock).mockReturnValue(LAPTOP);
    await open('/admin/site/pictures');
    await fireEvent.press(await screen.findByTestId(`picture-row-${SPARE.id}`));
    await fireEvent.press(await screen.findByTestId('picture-delete'));
    await fireEvent.press(within('picture-delete-sheet', words('admin.pictures.delete')));
    await waitFor(() => expect(deletePicture).toHaveBeenCalledWith(SPARE.id));
  });

  it('uploads every picture picked, and says how many', async () => {
    const picked = { uri: 'file:///a.png', type: 'image/png' as const, width: 800, height: 600, name: 'a' };
    jest.mocked(pickPictures).mockResolvedValue([picked, { ...picked, name: 'b' }]);
    jest.mocked(addPicture).mockResolvedValue(SPARE.id);
    await open('/admin/site/pictures');
    await fireEvent.press(await screen.findByTestId('pictures-upload'));
    await waitFor(() => expect(addPicture).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('2 pictures uploaded')).toBeTruthy();
  });

  it('gives support the pictures to see, with nothing to change', async () => {
    may(['admin:read', 'reports:write']);
    await open('/admin/site/pictures');
    await fireEvent.press(await screen.findByTestId(`picture-row-${SPARE.id}`));
    expect(await screen.findByTestId('picture-figure')).toBeTruthy();
    expect(screen.queryByTestId('pictures-upload')).toBeNull();
    expect(screen.queryByTestId('picture-save')).toBeNull();
  });
});

/** A button by its name inside one of the page's parts. */
function within(testID: string, name: string) {
  const part = screen.getByTestId(testID);
  return screen.getAllByRole('button', { name }).find((b) => isInside(b, part)) ?? part;
}

function isInside(node: { parent: unknown }, part: unknown): boolean {
  for (let at = node.parent as { parent: unknown } | null; at; at = at.parent as { parent: unknown } | null) if (at === part) return true;
  return false;
}

describe('Site settings', () => {
  it('shows what is saved, the code’s own words grey where nothing is, and saves only what was written', async () => {
    await open('/admin/site/settings');
    expect(await screen.findByTestId('site-door-headline')).toHaveProp('value', 'Fair shares, every week.');
    expect(screen.getByTestId('site-door-familyHeadline')).toHaveProp('placeholder', 'Chores that earn pocket money.');
    await fireEvent.changeText(screen.getByTestId('site-door-closing'), 'Free for every house.');
    await fireEvent.press(screen.getByRole('radio', { name: words('admin.siteSettings.lang.fr') }));
    expect(screen.getByTestId('site-door-headline')).toHaveProp('value', '');
    await fireEvent.changeText(screen.getByTestId('site-door-headline'), 'Des parts justes.');
    await fireEvent.press(screen.getByTestId('site-settings-save'));
    await waitFor(() =>
      expect(saveSiteSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          door: { en: { headline: 'Fair shares, every week.', closing: 'Free for every house.' }, fr: { headline: 'Des parts justes.' } },
          topics: [
            { slug: 'sharing', name: 'Sharing a house' },
            { slug: 'charts', name: 'Chore charts' },
            { slug: 'compare', name: 'Comparisons' },
          ],
        }),
      ),
    );
  });

  it('adds a topic at the end, and won’t save two with one name', async () => {
    await open('/admin/site/settings');
    await fireEvent.press(await screen.findByTestId('site-topic-new'));
    await fireEvent.changeText(screen.getByTestId('site-topic-name'), 'Money and bills');
    await fireEvent.press(screen.getByTestId('site-topic-keep'));
    expect(await screen.findByTestId('site-topic-money-and-bills')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('site-topic-new'));
    await fireEvent.changeText(screen.getByTestId('site-topic-name'), 'Chore charts');
    await fireEvent.press(screen.getByTestId('site-topic-keep'));
    await fireEvent.press(screen.getByTestId('site-settings-save'));
    expect(await screen.findByTestId('site-settings-problem')).toHaveTextContent(words('admin.siteSettings.problem.topicTwice'));
    expect(saveSiteSettings).not.toHaveBeenCalled();
  });

  it('gives support the settings to read, with nothing to save', async () => {
    may(['admin:read', 'reports:write']);
    await open('/admin/site/settings');
    expect(await screen.findByTestId('site-door-headline')).toBeTruthy();
    expect(screen.queryByTestId('site-settings-save')).toBeNull();
  });
});
