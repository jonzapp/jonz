// Cloudflare Turnstile, the bot check: on the app's email form (Supabase
// checks the token on sign-in, making an account and a forgotten password,
// once Provision has turned it on) and on the site's /report page (the API
// checks the token with TURNSTILE_SECRET). The site key is public: it goes
// in the page.

/** Jonz's widget, for jonz.app (and the phone apps, which load it as jonz.app). */
export const TURNSTILE_SITE_KEY = "0x4AAAAAAF3vzdZSg9iEAd8G";

/** Cloudflare's test key: always passes, on any address. Staging, previews and local Supabase don't check tokens. */
export const TURNSTILE_TEST_KEY = "1x00000000000000000000AA";

export const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** The real key on jonz.app (or a phone, `host` null); the test key anywhere else. */
export function turnstileKey(host: string | null): string {
  return host === null || host === "jonz.app" ? TURNSTILE_SITE_KEY : TURNSTILE_TEST_KEY;
}
