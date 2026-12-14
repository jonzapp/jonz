import { nameFromParts, type AppleClient } from '@app/core';

import type { SignInResult } from './auth';
import { setMyName } from './profile';
import { supabase } from './supabase';
import { callV1 } from './v1';

/** What Apple's sheet (iPhone) or window (the web) gave back. */
export type AppleAnswer = {
  /** Apple's identity token, which Supabase turns into a session. */
  idToken: string;
  /** The raw nonce whose SHA-256 Apple signed into the token. */
  nonce: string;
  /** Apple's one-time code, which the API swaps for a token it keeps. */
  code: string | null;
  /** The name, sent once, on the first sign-in. */
  name: { given?: string | null; middle?: string | null; family?: string | null } | null;
  /** Which of Jonz's Apple clients asked: the iPhone app or the web. */
  client: AppleClient;
};

/**
 * Signs in with what Apple gave back, on the iPhone and the web alike, then
 * keeps two things that only come now. Apple sends the name once, on the
 * first sign-in, and never in the token, so the new profile was named after
 * the (often relay) email address. And Apple's one-time code goes to the API,
 * which swaps it for a token so that deleting the account can end Apple's
 * link to Jonz (Apple's rule; docs/specs/apple-sign-in.md). Failing either is
 * no reason to fail the sign-in: housemates can rename themselves, and the
 * next sign-in sends a fresh code.
 */
export async function finishAppleSignIn(answer: AppleAnswer): Promise<SignInResult> {
  const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: answer.idToken, nonce: answer.nonce });
  if (error) throw error;
  if (!data.user) return 'signed-in';

  const name = nameFromParts([answer.name?.given, answer.name?.middle, answer.name?.family]);
  if (name) {
    await setMyName(data.user.id, name).catch((nameError: unknown) => {
      console.warn('Signed in with Apple, but could not keep the name it sent', nameError);
    });
  }
  if (answer.code) {
    await callV1('keep_apple_sign_in', { code: answer.code, client: answer.client }).catch((keepError: unknown) => {
      console.warn('Signed in with Apple, but could not keep its token', keepError);
    });
  }
  return 'signed-in';
}
