# Your settings follow your account

## What it does

What you set or put away in the app is the same on every phone and
computer you sign in on: Day or Night, the laptop's side bar folded or
open, the help tours you've seen, Today's tour and reminders offers once
you've answered them, and the notices at the top you've closed. (Glyn, 11
Dec 2026: "I kind of want to put all settings in the db for a user", "Do
this in one expandable place in db so we can extend in future".)

Already on the account, and left where they are because emails and pushes
read them on the server: your language (`profiles.language`), which
notifications you get and your quiet hours (`notification_prefs`), and your
days and preferences in a house (`members`).

Kept on the device on purpose: being signed in, whether this phone or
browser can get reminders, the copy of the last notices for when Jonz can't
be reached, and what comes before you sign in (the front door's Housemates
or Family pick, chores carried over from the free chore split tool, where
the visit came from). The owner admin's recent searches are history, not
settings, and stay too.

## Inputs and outputs

- One row per person in `account_settings`: `settings`, a JSON document of
  each setting by name. **A new setting is a new name in `AccountSettings`
  (`packages/core/src/account-settings.ts`): no migration.** The database
  only checks it's a document, and not huge; `/v1` takes only the names
  `AccountSettings` lists.
- `my_settings` (`GET /v1/me/settings`): the document, or null before
  you've set anything. A name that isn't there is not chosen yet.
- `save_settings` (`PATCH /v1/me/settings`, body `{ "settings": { … } }`):
  changes the names given and leaves the rest; a null takes one out.
- Both are operations in the registry, so MCP has them too.
- The app (`apps/client/src/hooks/account-settings.ts`) keeps a copy on the
  device under `jonz.settings`, so it opens in your look at once and has
  one signed out. A change goes to the copy and, signed in, to the account.
  `hooks/follow-settings.ts` reads the account when you sign in and each
  time the app comes back to the front.

## Edge cases

- **The device and the account differ** (`settingsOnSignIn` in core): the
  account wins each choice it has (look, side bar). One it hasn't got yet
  is taken from the device and saved to it, so the first device to sign in
  after this change seeds the account. What's been seen or put away (tours,
  offers, closed notices) is the account's and the device's together,
  unless the device's copy is someone else's: then only the choices carry
  over, since they're what that screen shows.
- **Offline:** a change that couldn't be saved is saved before the account
  is read again, so the account doesn't undo it.
- **Before the account has been read** since signing in, Today's tour and
  reminders offers wait, as either may have been answered elsewhere.
- **Signed out:** the device's copy is used and changed; nothing is saved.
- **A setting since taken out, or one that doesn't read right**, is
  skipped (`readSettings`), never the whole document.
- **The old device keys** (`theme`, `rail`, `jonz.reminderOffer`,
  `jonz.closed-notices`) are read once into the copy; the tours you'd seen
  were in your sign-in's metadata and the migration copied them in.
- **Deleting your account** clears the row (`finish_account_deletion`).

## Platforms

The same on iOS, Android and the web: the copy lives in each platform's
storage beside the session (`api/storage.ts`).

## Done when

- [x] Day or Night picked on one device shows on another after signing in,
  or coming back to the app.
- [x] A notice closed or an offer answered on one device stays away on
  the others.
- [x] A new setting needs only a name in `AccountSettings`.
