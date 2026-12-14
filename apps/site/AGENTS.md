<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## This app (apps/site)

The block above is Next.js's. These rules are this app's; the root AGENTS.md
has the project-wide rules (the words, the data, the ask-first list).

jonz.app's front door and articles, on the same address as the app (`docs/specs/site.md`):
the Vercel project `jonz-site` (Root Directory `apps/site`), a child of the
microfrontends group whose default is `jonz-web`. It serves only the
addresses `apps/client/microfrontends.json` gives it; everything else is the
app's. Its look is its own (`docs/style/site.md`), not the app's.

- **Pages are written out ahead of time** in each of `SITE_LANGUAGES`
  (`app/[lang]/`), and Pricing in each currency too. `proxy.ts` sends
  someone signed in on to /today and picks the language (and Pricing's
  currency); the address people see never changes. The articles
  (`app/articles/`, English) are written the first time they're asked for.
- **Articles come from the API, never the database** (`lib/api.ts`), and
  every page that reads them says `revalidate = 60`, so a change shows
  within two minutes. A page still works without them. `JONZ_API_URL`
  points a laptop's site at its own API (`http://localhost:3205`).
- **Every page draws `components/shell.tsx`** (html, body, font, colours,
  first touch, page views); the front door's and the articles' layouts are
  each a root layout around it.
- **Its own files go under `public/site-assets/`.** The site shares the
  address with the app, so a file at `public/x.png` would be asked of the
  app. Next.js's own files get the prefix from `withMicrofrontends`.
- **Links to the app are plain `<a>`**, so the page loads afresh and the app
  serves it; `next/link` only for the site's own pages.
- **Words** come from `@app/core` (`wordsFor`): the site's own lines are in
  `locales/*/site.json`; a line the app already says is the app's own.
- **Colours** only from `lib/look.ts` (Bin Night's values) through CSS
  variables in `app/site.css`; never typed by hand.
- `npm run dev` serves it alone on 3305 (`/en` and `/fr` work without the
  proxy's rewrite too). Its tests are pure (`tests/unit`): no network, no clock.
