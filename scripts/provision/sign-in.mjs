// Which ways in Supabase Auth offers, production's and staging's alike: the
// fields lib.mjs's auth settings send for Google, Apple and Microsoft, and
// what is wrong with Apple's as read back. Pure, like lib.mjs (tests:
// sign-in.test.ts).
import { appleClientIds } from "../../packages/core/src/apple-sign-in.ts";

/**
 * Every Google client Supabase accepts an ID token for, comma-separated: the
 * web's first (its OAuth redirect uses the first), then iOS and Android.
 */
export function googleClientIds(c, google) {
  return [google.clientId, c.google.iosClientId, ...c.google.androidClientIds].filter(Boolean).join(",");
}

/**
 * Google's iOS sign-in puts a nonce in its token that the app can't see, so
 * Supabase can only accept it with the nonce check off (Supabase's guide).
 * That weakens replay protection, so it stays on until there is an iOS client.
 */
export const googleSkipsNonce = (c) => Boolean(c.google.iosClientId);

/**
 * The sign-in providers' fields. Microsoft stays off until Jonz is a verified
 * publisher (docs/brand/README.md). Google is on once its web client is given.
 * Apple is on once config.mjs says the Apple developer account is set up
 * (docs/specs/apple-sign-in.md): Supabase then takes Apple's identity tokens
 * for the website's Services ID and the iPhone app's App ID (core's
 * appleClientIds). Apple needs no secret, as neither signs in through
 * Supabase's redirect.
 */
export function providerFields(c, google) {
  const body = { external_azure_enabled: false, external_apple_enabled: c.apple.enabled };
  if (c.apple.enabled) body.external_apple_client_id = appleClientIds();
  if (google) {
    body.external_google_enabled = true;
    body.external_google_client_id = googleClientIds(c, google);
    body.external_google_secret = google.secret;
    body.external_google_skip_nonce_check = googleSkipsNonce(c);
  }
  return body;
}

/** What is wrong with Sign in with Apple's settings as read back. */
export function appleProblems(actual, c) {
  if (!c.apple.enabled) return actual.external_apple_enabled ? ["Sign in with Apple is on, but config.mjs has it off until the Apple developer account is set up"] : [];
  const problems = [];
  if (!actual.external_apple_enabled) problems.push("Sign in with Apple is off");
  if (String(actual.external_apple_client_id ?? "") !== appleClientIds()) problems.push(`Apple's client IDs aren't ${appleClientIds()}`);
  return problems;
}
