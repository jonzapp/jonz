import { wordsFor } from '@app/core';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useContext } from 'react';
import { Text, useWindowDimensions } from 'react-native';

import { OwnerAskDock, OwnerAskProvider, OwnerAskSheet } from '@/components/admin/owner-ask-panel';
import { BarEdgeContext } from '@/components/title-bar';

const words = wordsFor('en', 'housemates');
/** What the stand-in chat says, to find it by. */
const MOCK_CHAT = 'The owner chat';

// The page the owner is on, which a test moves on.
let mockPath = '/admin/overview';
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => mockPath,
}));
// The chat itself reads the owner's chats; here it's only what's open.
jest.mock('@/components/admin/owner-ask', () => {
  const { Text: Words } = jest.requireActual<typeof import('react-native')>('react-native');
  return { OwnerAsk: () => <Words>{MOCK_CHAT}</Words> };
});
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 1440, height: 900, scale: 1, fontScale: 1 })),
}));

const PHONE = { width: 412, height: 915, scale: 1, fontScale: 1 };
const LAPTOP = { width: 1440, height: 900, scale: 1, fontScale: 1 };

/** The sparkles every admin title bar carries at its edge. */
function Sparkles() {
  return <>{useContext(BarEdgeContext)}</>;
}

/** The admin layout's pieces: the sparkles, the dock beside the page, the cover on a phone. */
function Admin({ page }: { page: string }) {
  return (
    <OwnerAskProvider>
      <Sparkles />
      <Text>{page}</Text>
      <OwnerAskDock />
      <OwnerAskSheet />
    </OwnerAskProvider>
  );
}

/** Opens the chat on the Overview, then goes on to Houses. */
async function openThenGoToHouses() {
  mockPath = '/admin/overview';
  const view = await render(<Admin page="Overview" />);
  await fireEvent.press(screen.getByRole('button', { name: words('admin.ask.open') }));
  expect(screen.getByText(MOCK_CHAT)).toBeVisible();
  mockPath = '/admin/houses';
  await view.rerender(<Admin page="Houses" />);
}

describe('the owner’s Ask Jonz', () => {
  it('stays open beside the page from page to page on a laptop', async () => {
    (useWindowDimensions as jest.Mock).mockReturnValue(LAPTOP);
    await openThenGoToHouses();
    expect(screen.getByTestId('owner-ask-panel')).toBeVisible();
    expect(screen.getByText(MOCK_CHAT)).toBeVisible();
  });

  it('puts itself away on a phone when a chip opens a page', async () => {
    (useWindowDimensions as jest.Mock).mockReturnValue(PHONE);
    await openThenGoToHouses();
    expect(screen.queryByText(MOCK_CHAT)).not.toBeVisible();
  });
});
