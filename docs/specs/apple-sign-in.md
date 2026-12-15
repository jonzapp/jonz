# Sign in with Apple

## What it does

On the iPhone app and on jonz.app, **Continue with Apple** sits above
Continue with Google. It signs you in with your Apple account, keeps the name
Apple sends once, and, when you delete your account, tells Apple to end its
link to Jonz, as Apple requires (App Store guideline 5.1.1(v), TN3194).

Glyn's steps in Apple's developer account, and why each one: the doc
[Sign in with Apple: steps](https://claude.ai/artifact/57AQxsdS4Mn3tNsFeJeoYv).

## Inputs and outputs

Apple calls each way in a client. `APPLE_CLIENTS` in
`packages/core/src/apple-sign-in.ts` has both:

- `app.jonz`: the iPhone app's bundle ID, also its App ID (`app.json`;
  `theme.test.ts` keeps them alike).
- `app.jonz.web`: the website's Services ID, grouped under the App ID, with
  domains jonz.app and staging.jonz.app and return URLs `<site>/signin`
  (`appleReturnUrl`).

Signing in, both platforms:

1. The app makes a nonce (`nonce.ts`) and opens Apple's own sheet (iPhone,
   `expo-apple-authentication`, `api/apple.ts`) or Apple's sign-in box in a
   popup (web, Sign in with Apple JS, `api/apple.web.ts`).
2. Apple answers with an identity token, a one-time code and, the first time
   only, the name.
3. `finishAppleSignIn` (`api/apple-finish.ts`) hands Supabase the token and
   the raw nonce (`signInWithIdToken`), keeps the name (`set_my_name`) and
   sends the code to `keep_apple_sign_in` (`POST /v1/me/apple-sign-in`,
   `{ code, client: "app" | "web" }`). Failing either of the last two never
   fails the sign-in.
4. The API swaps the code at Apple (`POST https://appleid.apple.com/auth/token`,
   with a client secret it signs on the spot from the key: an ES256 JWT,
   five minutes long) and keeps the refresh token in `apple_sign_ins`, one row
   per person and client, server only. It refuses a code whose Apple account
   isn't one of the caller's Supabase identities (`apple_not_yours`).

The web uses Apple's box rather than Supabase's OAuth redirect, so Supabase
never needs Apple's client secret, which expires every six months, and the
name arrives on the first sign-in as it does on the iPhone.

Deleting an account (`lib/account/deletions.ts`): before the account goes,
the tick revokes each kept token at Apple (`POST /auth/revoke`) and deletes
its row (`lib/account/apple-links.ts`).

Apple's server-to-server notices (`POST /api/apple/events`, the App ID's
endpoint): a JWT signed by Apple, checked against Apple's keys, for the App
ID. `consent-revoked` and `account-delete` forget that person's tokens;
email changes need nothing, as Supabase reads the email from each sign-in.

Switching it on: `apple.enabled` in `scripts/provision/config.mjs` turns on
Supabase's Apple provider with client IDs `app.jonz.web,app.jonz`
(`appleClientIds`, website first) for production and staging. The web asks
Supabase's `/auth/v1/settings` and shows its button only once Apple is on.
The API needs `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` in
jonz-api's environment.

## Edge cases

- Closing Apple's sheet or box is "cancelled", not a failure.
- Hide My Email: the account's email is Apple's relay address. Apple only
  forwards mail from the sources registered in the developer account
  (jonz.app, send.jonz.app, hello@jonz.app, support@jonz.app).
- No key yet: sign-in still works (nothing is kept, `apple_not_set_up`), and
  deleting an account that has a kept token waits until the key is back, so
  no link is left behind.
- Apple down when deleting: the deletion waits for the next tick.
- Apple's token has no name after the first sign-in; the API never needs it.
- An Apple account whose email matches a Google or email account becomes
  the same Supabase user (Supabase links verified emails).

## Platforms

- iOS: Apple's own button (`AppleAuthenticationButton`), its look Apple's
  rule. Needs the Sign in with Apple capability (`usesAppleSignIn`) and a
  development build.
- Web: a kit `Button` like Google's, first in the same row, with Apple's
  mark (`apple-icon.tsx`).
- Android: no Apple. Google and email only.

## Done when

- [ ] On staging, Continue with Apple signs a new account in, named as Apple
  said, and `apple_sign_ins` has its token.
- [ ] Deleting that account revokes the token: it disappears from Apple's
  "Sign in with Apple" list in the Apple account settings.
- [ ] The iPhone app signs in on a development build.
