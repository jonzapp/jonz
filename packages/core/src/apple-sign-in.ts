/**
 * Sign in with Apple's ids (docs/specs/apple-sign-in.md). Apple calls each
 * one a client: the iPhone app signs in as its bundle ID (an App ID), and
 * jonz.app as a Services ID grouped under it. Supabase accepts Apple's
 * tokens for both, the website's listed first (scripts/provision), and the
 * API swaps either's one-time code for the token that ends the link when an
 * account is deleted (apps/api/lib/account/apple-links.ts).
 */
export const APPLE_CLIENTS = {
  /** The iPhone app: its bundle ID, which apps/client/app.json must match. */
  app: "app.jonz",
  /** jonz.app and staging.jonz.app, through Apple's own sign-in box. */
  web: "app.jonz.web",
} as const;

export type AppleClient = keyof typeof APPLE_CLIENTS;
export const APPLE_CLIENT_KINDS = Object.keys(APPLE_CLIENTS) as AppleClient[];

/**
 * Every client id, comma-separated, as Supabase's Apple provider takes them:
 * the website's first, because Supabase's own redirect sign-in uses the
 * first (Jonz doesn't, but a wrong order would break it if it ever did).
 */
export const appleClientIds = (): string => [APPLE_CLIENTS.web, APPLE_CLIENTS.app].join(",");

/**
 * The page Apple's sign-in box says it returns to on the website. The box
 * answers in a popup, so nobody lands there, but Apple checks it against the
 * Services ID's return URLs, and the API sends the same one when it swaps
 * the website's code.
 */
export const appleReturnUrl = (origin: string): string => `${origin.replace(/\/+$/, "")}/signin`;

/**
 * Apple's own script for the website's sign-in box (Sign in with Apple JS),
 * loaded only when Apple is switched on.
 */
export const APPLE_SIGN_IN_SCRIPT = "https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js";
