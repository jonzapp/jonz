import { signInReason, wordsFor } from '@app/core';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Platform } from 'react-native';

import { appleSignInAvailable, signInWithApple, signInWithGoogle } from '@/api/auth';
import SignIn from '@/app/signin';
import { TAP } from '@/theme';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/email-auth', () => ({}));
jest.mock('@/api/auth', () => ({
  appleSignInAvailable: jest.fn(),
  signInWithApple: jest.fn(),
  signInWithGoogle: jest.fn(),
}));

// Apple's button is a native view; a plain button stands in for it.
jest.mock('expo-apple-authentication', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    AppleAuthenticationButton: ({ onPress, testID }: { onPress: () => void; testID?: string }) =>
      createElement(Pressable, { accessibilityRole: 'button', onPress, testID }, createElement(Text, null, 'Continue with Apple')),
    AppleAuthenticationButtonType: { CONTINUE: 1 },
    AppleAuthenticationButtonStyle: { WHITE: 0, BLACK: 2 },
  };
});

const available = appleSignInAvailable as jest.Mock;
const google = signInWithGoogle as jest.Mock;
const apple = signInWithApple as jest.Mock;

async function open(url = '/signin') {
  await renderRouter({ signin: SignIn }, { initialUrl: url });
}

beforeEach(() => {
  jest.clearAllMocks();
  available.mockResolvedValue(false);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('sign-in on Android and the web', () => {
  it('offers Google, with the web’s words', async () => {
    await open();
    expect(screen.getByRole('header', { name: words('door.signIn.heading') })).toBeOnTheScreen();
    expect(screen.getByText(signInReason(null))).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: words('door.signIn.google') })).toBeOnTheScreen();
    // Microsoft is off until Jonz is a verified Microsoft publisher.
    expect(screen.queryByText(/Microsoft/)).toBeNull();
    expect(screen.queryByTestId('apple-sign-in')).toBeNull();
    // Production builds never offer the demo house (EXPO_PUBLIC_STAGE is staging's alone).
    expect(screen.queryByTestId('demo-sign-in')).toBeNull();
    expect(screen.queryByTestId('staging-ribbon')).toBeNull();
    expect(screen.getByText(words('door.signIn.sameAccount'))).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: words('door.signIn.privacy') })).toHaveProp('href', '/privacy');
    expect(screen.getByRole('link', { name: words('door.signIn.termsLink') })).toHaveProp('href', '/terms');
  });

  it('signs in with Google, and a closed sheet is no failure', async () => {
    google.mockResolvedValue('cancelled');
    await open();
    await fireEvent.press(screen.getByRole('button', { name: words('door.signIn.google') }));
    expect(google).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: words('door.signIn.google') })).toBeEnabled();
  });

  it('stays busy while the web leaves for Google, carrying where you were going', async () => {
    google.mockResolvedValue('redirected');
    await open('/signin?next=%2Fhouse%2Fnew');
    await fireEvent.press(screen.getByRole('button', { name: words('door.signIn.google') }));
    expect(google).toHaveBeenCalledWith('/signin?next=%2Fhouse%2Fnew');
    // Busy at once, and says so once the wait shows.
    expect(screen.getByTestId('google-sign-in')).toBeBusy();
    expect(await screen.findByRole('button', { name: words('door.signIn.googleBusy') })).toBeDisabled();
  });

  it('says so when Google fails, and lets you try again', async () => {
    google.mockRejectedValue(new Error('DEVELOPER_ERROR'));
    await open();
    await fireEvent.press(screen.getByRole('button', { name: words('door.signIn.google') }));
    expect(screen.getByRole('alert')).toHaveTextContent(words('door.signIn.failed', { provider: 'Google' }));
    expect(screen.getByRole('button', { name: words('door.signIn.google') })).toBeEnabled();
  });

  it('says so when the web comes back with an error, without guessing whose', async () => {
    await open('/signin?error=access_denied');
    expect(screen.getByRole('alert')).toHaveTextContent(words('door.signIn.returnFailed'));
  });

  it('sets the page on the taped sign, with the small print under it', async () => {
    await open();
    expect(screen.getByTestId('hazard-tape', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getByText(words('door.signIn.terms'))).toBeOnTheScreen();
    // The links are the same size as the line they follow.
    for (const label of [words('door.signIn.terms'), words('door.signIn.privacy'), words('door.signIn.termsLink')]) {
      expect(screen.getByText(label)).toHaveStyle({ fontSize: 14 });
    }
    const home = screen.getByRole('link', { name: 'Jonz' });
    expect(home).toHaveProp('href', '/');
    expect(home).toHaveStyle({ minHeight: TAP });
  });
});

describe("the front door's choice", () => {
  it('says where starting a house leads, and Google brings the web back carrying it', async () => {
    google.mockResolvedValue('redirected');
    await open('/signin?next=%2Fhouse%2Fnew');
    expect(screen.getByText(words('door.welcome.startReason'))).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: words('door.signIn.google') }));
    expect(google).toHaveBeenCalledWith('/signin?next=%2Fhouse%2Fnew');
  });

  it('says where an invite leads, and Google brings the web back carrying it', async () => {
    google.mockResolvedValue('redirected');
    await open('/signin?next=%2Fwelcome');
    expect(screen.getByText(words('door.welcome.inviteReason'))).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: words('door.signIn.google') }));
    expect(google).toHaveBeenCalledWith('/signin?next=%2Fwelcome');
  });

  it('says so when the web is turned back, and keeps the choice', async () => {
    google.mockResolvedValue('redirected');
    await open('/signin?next=%2Fhouse%2Fnew&error=access_denied&error_description=denied');
    expect(screen.getByRole('alert')).toHaveTextContent(words('door.signIn.returnFailed'));
    expect(screen.getByText(words('door.welcome.startReason'))).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: words('door.signIn.google') }));
    expect(google).toHaveBeenCalledWith('/signin?next=%2Fhouse%2Fnew');
  });

  it.each(['%2F%2Fevil.example', 'https%3A%2F%2Fevil.example', '%2Fsignin', '%2Ftoday'])(
    'never sends the web off the site, or anywhere but sign-in (next=%s)',
    async (next) => {
      google.mockResolvedValue('redirected');
      await open(`/signin?next=${next}`);
      expect(screen.getByText(signInReason(null))).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: words('door.signIn.google') }));
      expect(google).toHaveBeenCalledWith('/signin');
    },
  );
});

describe('sign-in on iOS', () => {
  beforeEach(() => available.mockResolvedValue(true));

  it('offers Apple first, and warns that a second account starts with no house', async () => {
    await open();
    expect(await screen.findByTestId('apple-sign-in')).toBeOnTheScreen();
    expect(screen.getByText(words('door.signIn.eitherAccount'))).toBeOnTheScreen();
    expect(screen.getByText(words('door.signIn.sameAccount'))).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: words('door.signIn.google') })).toBeOnTheScreen();
  });

  it('keeps the warning when the front door sent you, since a new house stays with the account chosen', async () => {
    await open('/signin?next=%2Fhouse%2Fnew');
    expect(await screen.findByTestId('apple-sign-in')).toBeOnTheScreen();
    expect(screen.getByText(words('door.signIn.eitherAccount'))).toBeOnTheScreen();
    expect(screen.queryByText(words('door.welcome.startReason'))).not.toBeOnTheScreen();
  });

  it('signs in with Apple, and names Apple when it fails', async () => {
    apple.mockRejectedValue(new Error('invalid nonce'));
    await open();
    await act(async () => {
      fireEvent.press(await screen.findByTestId('apple-sign-in'));
    });
    expect(apple).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent(words('door.signIn.failed', { provider: 'Apple' }));
  });
});

describe('sign-in on the web, once Apple is switched on', () => {
  const os = Platform.OS;
  beforeEach(() => {
    Platform.OS = 'web';
    available.mockResolvedValue(true);
  });
  afterEach(() => {
    Platform.OS = os;
  });

  it("offers Apple first, as a button like Google's, with the same warning", async () => {
    await open();
    const appleButton = await screen.findByRole('button', { name: words('door.signIn.apple') });
    const googleButton = screen.getByRole('button', { name: words('door.signIn.google') });
    expect(appleButton).toBeOnTheScreen();
    expect(screen.getAllByRole('button').indexOf(appleButton)).toBeLessThan(screen.getAllByRole('button').indexOf(googleButton));
    expect(screen.getByText(words('door.signIn.eitherAccount'))).toBeOnTheScreen();
  });

  it('holds Google still while Apple signs in, and names Apple when it fails', async () => {
    let fail!: (reason: Error) => void;
    apple.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    await open();
    await fireEvent.press(await screen.findByRole('button', { name: words('door.signIn.apple') }));
    expect(apple).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('apple-sign-in')).toBeBusy();
    await fireEvent.press(screen.getByRole('button', { name: words('door.signIn.google') }));
    expect(google).not.toHaveBeenCalled();
    await act(async () => fail(new Error('popup_blocked_by_browser')));
    expect(screen.getByRole('alert')).toHaveTextContent(words('door.signIn.failed', { provider: 'Apple' }));
    expect(screen.getByRole('button', { name: words('door.signIn.apple') })).toBeEnabled();
  });

  it('shows no Apple while Apple is switched off', async () => {
    available.mockResolvedValue(false);
    await open();
    expect(screen.getByRole('button', { name: words('door.signIn.google') })).toBeOnTheScreen();
    expect(screen.queryByTestId('apple-sign-in')).toBeNull();
  });
});
