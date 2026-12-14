import { APPLE_CLIENTS, APPLE_SIGN_IN_SCRIPT, appleReturnUrl } from '@app/core';

import { finishAppleSignIn } from './apple-finish';
import type { SignInResult } from './auth';
import { appleNonce } from './nonce';
import { authBase } from './supabase';

// Sign in with Apple on the web, through Apple's own sign-in box (Sign in
// with Apple JS) in a popup. It answers with an identity token, as the
// iPhone's sheet does, so the web signs in the same way: no redirect through
// Supabase, and no client secret to renew every six months
// (docs/specs/apple-sign-in.md).

type AppleAuth = {
  init: (config: { clientId: string; scope: string; redirectURI: string; nonce: string; usePopup: boolean }) => void;
  signIn: () => Promise<AppleSignInAnswer>;
};
type AppleSignInAnswer = {
  authorization: { id_token?: string; code?: string };
  user?: { name?: { firstName?: string; lastName?: string } };
};
declare global {
  interface Window {
    AppleID?: { auth: AppleAuth };
  }
}

/** Apple's script, loaded once for the page. */
let loading: Promise<AppleAuth> | null = null;
function loadApple(): Promise<AppleAuth> {
  loading ??= new Promise((resolve, reject) => {
    if (window.AppleID) return resolve(window.AppleID.auth);
    const script = document.createElement('script');
    script.src = APPLE_SIGN_IN_SCRIPT;
    script.async = true;
    script.onload = () => (window.AppleID ? resolve(window.AppleID.auth) : reject(new Error('Apple’s sign-in did not load')));
    script.onerror = () => {
      loading = null;
      reject(new Error('Apple’s sign-in did not load'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/**
 * Apple's box set up with a fresh nonce, ready before the tap: the popup has
 * to open straight from the tap, or the browser blocks it, so nothing slow
 * (loading the script, hashing the nonce) can come between them. Gives the
 * raw nonce, which Supabase checks against the hash Apple signs in.
 */
let ready: Promise<{ auth: AppleAuth; nonce: string }> | null = null;
function prepare(): Promise<{ auth: AppleAuth; nonce: string }> {
  const mine = Promise.all([loadApple(), appleNonce()]).then(([auth, nonce]) => {
    auth.init({
      clientId: APPLE_CLIENTS.web,
      scope: 'name email',
      redirectURI: appleReturnUrl(window.location.origin),
      nonce: nonce.hashed,
      usePopup: true,
    });
    return { auth, nonce: nonce.raw };
  });
  ready = mine;
  mine.catch(() => {
    if (ready === mine) ready = null;
  });
  return mine;
}

/** Whether Supabase has Apple switched on: until it does, the web offers no Apple. */
async function appleSwitchedOn(): Promise<boolean> {
  const response = await fetch(`${authBase()}/auth/v1/settings`);
  if (!response.ok) return false;
  const settings = (await response.json()) as { external?: { apple?: unknown } };
  return settings.external?.apple === true;
}

/** True once Apple is switched on and its box is ready to open. */
export async function appleSignInAvailable(): Promise<boolean> {
  try {
    if (!(await appleSwitchedOn())) return false;
    await (ready ?? prepare());
    return true;
  } catch {
    return false;
  }
}

/** Closing Apple's box, or pressing its Cancel, is no failure. */
function isCancel(error: unknown): boolean {
  const code = typeof error === 'object' && error !== null ? (error as { error?: unknown }).error : null;
  return code === 'popup_closed_by_user' || code === 'user_cancelled_authorize';
}

export async function signInWithApple(): Promise<SignInResult> {
  const { auth, nonce } = await (ready ?? prepare());
  // A nonce works once: the next tap gets a new one.
  ready = null;
  let answer: AppleSignInAnswer;
  try {
    answer = await auth.signIn();
  } catch (error) {
    if (isCancel(error)) return 'cancelled';
    throw new Error(`Apple’s sign-in failed: ${JSON.stringify(error)}`);
  } finally {
    void prepare().catch(() => undefined);
  }
  if (!answer.authorization.id_token) throw new Error('Apple sent no identity token.');
  return finishAppleSignIn({
    idToken: answer.authorization.id_token,
    nonce,
    code: answer.authorization.code ?? null,
    name: answer.user?.name ? { given: answer.user.name.firstName, family: answer.user.name.lastName } : null,
    client: 'web',
  });
}
