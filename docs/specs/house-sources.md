# Where new houses come from

## What it does

Before Jonz spends anything on reaching more houses (the marketing plan of
10 December 2026, "Be the answer"), it counts where each new house came
from. The owner's Overview says how many of the week's or month's new houses
came from each source, and what their starters said when asked "How did you
find Jonz?". Vercel Web Analytics counts visits to the website, without
cookies.

## Inputs and outputs

- **The first link of a visit.** When the web app opens, it notes once per
  tab (`sessionStorage`, so it survives Google's sign-in redirect and is
  gone when the tab closes) the link's `ref`, `utm_source`, `utm_medium` and
  `utm_campaign` (small letters, at most 100 characters each), the host of
  the site that sent it (not jonz.app's own, and without `www.`), and the
  page it opened, with any join code, offer code or id taken out
  (`firstTouch` in `packages/core/src/house-source.ts`;
  `apps/client/src/api/first-touch.web.ts`). Nothing is noted on a phone app.
- **Start your house** asks, under the house's settings, "How did you find
  Jonz?": a Select of Someone I know, A search engine, An AI assistant,
  Reddit, TikTok Instagram or YouTube, An article or blog, Somewhere else,
  and Rather not say. It's optional, starts on Choose one, and isn't asked
  when you start a house from the one you're leaving (that's moving on).
- **`create_house`** takes both, as `source` and `foundBy` on `/v1`
  (`p_source` jsonb and `p_found_by` in the database), each optional, and
  keeps them in `house_sources`, one row a house, only when it was given
  something. The table is server only: nobody in the house reads it, and it
  goes with the house.
- **Overview** (`owner_overview`) adds, for the span's new houses:
  - `sources`: each house counted once, by the first of these that fits:
    Moving on (started from a house someone left), a link (its `ref`, else
    its `utm_source`), the site that sent it, Straight to jonz.app (a source
    row with neither), or Not known (no row: started before this, or in a
    phone app). Most first, the top six, then Everywhere else.
  - `said`: how many gave each answer, most first, Didn't say last. Houses
    started by moving on count only if they answered.
- **Vercel Web Analytics** (`@vercel/analytics`, `inject` in
  `apps/client/src/api/web-analytics.web.ts`) runs only on jonz.app and
  staging.jonz.app, never in development. Each page view's address keeps
  only `ref` and `utm_*`, has codes and ids taken out (`analyticsUrl`), and
  the owner's `/admin` pages aren't counted. It must be switched on in the
  `jonz-web` project's Analytics tab (DEPLOYMENT.md); until it is, the
  script's address answers 404 and nothing is counted. When on, Vercel gives
  each build the counter's own addresses for this site (a path ad blockers
  don't know) as `*_VERCEL_OBSERVABILITY_*` variables;
  `apps/client/scripts/build-web.mjs` passes them to Expo as
  `EXPO_PUBLIC_VERCEL_OBSERVABILITY_*` and says in the build log which it
  found. A build without them uses `/_vercel/insights`, which blockers stop.

## Edge cases

- A tag longer than 100 characters is cut; an empty one is left out. A bad
  answer is refused (`house_sources_found_by_check`) and no house starts.
- A visit that lands from a link and signs in with Google keeps its first
  link: the tab's note is written once and the sign-in round trip doesn't
  replace it.
- An app that predates this starts houses as before: both arguments are
  optional, so Vercel and Supabase can deploy in either order.
- Storage that refuses (a private window that blocks it) notes nothing and
  starts the house anyway.
- No new houses in the span: "No new houses this week yet", once.

## Platforms

Web only for the link and analytics (`.web.ts` files; the phone apps' stubs
do nothing, and their houses count as Not known). The question shows on
every platform.

## Done when

- [x] A house started from a tagged link keeps its tags, site and landing
      page; one started with nothing keeps no row (`tests/db/house-sources.test.ts`).
- [x] Start your house asks the optional question and sends the answer with
      the visit's source.
- [x] Overview shows the span's new houses by source and by answer.
- [ ] Web Analytics switched on in `jonz-web` (Glyn, in Vercel).
