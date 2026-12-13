import { OWNER_PERMISSION_NAMES, wordsFor } from '@app/core';
import { QueryClientProvider } from '@tanstack/react-query';
import { Slot } from 'expo-router';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { useWindowDimensions } from 'react-native';

import { ownerStatus } from '@/api/owner';
import { makePromotion, promotion, promotionsCount, promotionsPage } from '@/api/promotions';
import AdminLayout from '@/app/admin/_layout';
import PromotionPage from '@/app/admin/promotions/[id]';
import PromotionsPage from '@/app/admin/promotions/index';
import NewPromotionPage from '@/app/admin/promotions/new';
import { LookProvider } from '@/hooks/look';
import { useFollowPages } from '@/hooks/use-back';
import { testQueryClient } from '@/testing/query';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/owner', () => ({ ownerStatus: jest.fn() }));
jest.mock('@/api/promotions', () => ({
  ...jest.requireActual<typeof import('@/api/promotions')>('@/api/promotions'),
  makePromotion: jest.fn(),
  promotion: jest.fn(),
  promotionsPage: jest.fn(),
  promotionsCount: jest.fn(),
}));
jest.mock('@/api/supabase', () => ({ supabase: {} }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ session: { user: { id: 'owner' } }, house: null, refresh: jest.fn() }),
}));

const PHONE = { width: 390, height: 844, scale: 3, fontScale: 1 };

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
      'admin/promotions/index': PromotionsPage,
      'admin/promotions/new': NewPromotionPage,
      'admin/promotions/[id]': PromotionPage,
    },
    { initialUrl: url },
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  (useWindowDimensions as jest.Mock).mockReturnValue(PHONE);
  jest.mocked(ownerStatus).mockResolvedValue({ owner: true, mfa: true, role: 'owner', permissions: [...OWNER_PERMISSION_NAMES] });
  jest.mocked(promotionsPage).mockResolvedValue({ items: [], more: false, next: null });
  jest.mocked(promotionsCount).mockResolvedValue(0);
  jest.mocked(makePromotion).mockResolvedValue({ ok: true, id: 'p9', code: 'SPRING', ready: true });
  jest.mocked(promotion).mockResolvedValue(null);
});

describe('A new promotion on a phone', () => {
  it('once made, opens in place of the form, so back goes to Promotions', async () => {
    await open('/admin/promotions');
    await fireEvent.press(await screen.findByTestId('promotion-new'));
    await fireEvent.changeText(await screen.findByTestId('promotion-name'), 'Spring');
    await fireEvent.press(screen.getByTestId('promotion-make'));
    expect(await screen.findByTestId('admin-promotion')).toBeTruthy();

    // Not back to the form just filled in.
    await fireEvent.press(screen.getByRole('button', { name: words('common.shell.backTo', { place: words('admin.promotions.page') }) }));
    await waitFor(() => expect(screen.queryByTestId('admin-promotion-new', { includeHiddenElements: true })).toBeNull());
    expect(screen.getByTestId('admin-promotions')).toBeTruthy();
  });
});
