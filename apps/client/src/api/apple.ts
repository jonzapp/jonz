import * as AppleAuthentication from 'expo-apple-authentication';
import { Platform } from 'react-native';

import { finishAppleSignIn } from './apple-finish';
import type { SignInResult } from './auth';
import { appleNonce } from './nonce';

// Sign in with Apple on the iPhone, through Apple's own sheet: App Store
// guideline 4.8 asks for it beside Google there. Android has none; the web
// has its own (apple.web.ts).

/** True on an iOS device that can show Apple's sheet. */
export async function appleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  return AppleAuthentication.isAvailableAsync();
}

function isCancel(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'ERR_REQUEST_CANCELED';
}

export async function signInWithApple(): Promise<SignInResult> {
  const nonce = await appleNonce();
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: nonce.hashed,
    });
  } catch (error) {
    if (isCancel(error)) return 'cancelled';
    throw error;
  }
  if (!credential.identityToken) throw new Error('Apple sent no identity token.');

  return finishAppleSignIn({
    idToken: credential.identityToken,
    nonce: nonce.raw,
    code: credential.authorizationCode,
    name: credential.fullName
      ? { given: credential.fullName.givenName, middle: credential.fullName.middleName, family: credential.fullName.familyName }
      : null,
    client: 'app',
  });
}
