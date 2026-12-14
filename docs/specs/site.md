# The site: jonz.app's front door

## What it does

jonz.app's front door is its own small Next.js site (`apps/site`), apart from
the app (`apps/client`) but on the same address, so it loads fast, reads as
the site rather than the app, and can grow articles and pages edited from
the owner's admin pages without a release of the app. Someone signed in who
opens jonz.app goes straight on to Today, as before. Every address the app
had stays the app's. Plan and picks: the "Jonz site" plan doc and its
mockups (12 December 2026); Glyn picked Vercel microfrontends over one
project with Vercel Services, the "Bin night" look, and one look with no
Night.

## How the address is shared

- **Vercel microfrontends.** Two projects in one microfrontends group:
  `jonz-web` (the app, the default) and `jonz-site`. Which project serves an
  address is decided by `apps/client/microfrontends.json`, read from the
  app's live deployment, within the same request (no extra hop). The site
  claims `/`, `/report`, `/pricing`, the articles (`/articles` and everything under
  it), the open guide (`/guide` and its pages), `sitemap.xml`, `robots.txt` and its own files under `/site-assets` (its
  Next.js files and `public/site-assets`); every other address is the
  app's, as before.
  `apps/site/tests/unit/routing.test.ts` holds both lists.
- **Signed in.** The app keeps a cookie, `jonz-in` (`SIGNED_IN_COOKIE` in
  `packages/core/src/site.ts`), while a session is kept on this browser. It
  says only that: the session stays in the app's own storage. The site's
  `proxy.ts` sends `/` with that cookie to `/today` (307). A cookie left
  behind by a session that ran out lands on Today once; the app finds no
  session, sends them to sign in, and clears it.
- **Language.** The proxy serves `/` in the browser's first language when
  the site has it (`siteLanguage`), English otherwise, without changing the
  address. Each language's page is written out ahead of time
  (`app/[lang]`, English and French). The articles are English, whatever
  the browser's language (`app/articles`, a root layout of its own).
- **The open guide.** `/guide` and `/guide/<page>` are the guide's pages
  (the `pages` table, kind `guide`, `docs/specs/help-and-tours.md`) with a
  new house's numbers, in the browser's language, French where a page is
  written in it and English where not (`app/[lang]/guide`, read from
  `GET /api/guide`). Signed in, the proxy sends them to their own house's
  guide in the app (`/house/guide/<page>`, 307); an old address with an
  underscore (`/guide/fair_shares`) moves to its own (308). A family's
  page isn't on it (not found). The build writes each page out but never
  fails for the guide: a merge builds the site and the API at once, so
  with no answer yet the pages are written empty and again within a minute.
- **Reading the articles.** The site never reads the database: it asks the
  API (`GET /api/articles`, `docs/specs/articles.md`), at api.jonz.app in
  production and api.staging.jonz.app on staging (`JONZ_API_URL` on a
  laptop), and writes each page again at most once a minute. Without an
  answer the front door leaves its articles out and the list says so.
- **The app's own front door** stays for the phone apps and a laptop's own
  build. On the web, reached from inside the app (a sign's J, Back to the
  front door), it loads `/` afresh so the site serves it; an app opened at
  `/` itself (no site in front) keeps its own, so it never loads round in a
  circle (`apps/client/src/api/site-door.web.ts`).

## What the front door shows

The Bin night look (`docs/style/site.md`): the ink canvas with the
Housemates / Family switch (kept under the app's key, so Start a house
opens with it), the headline, the two ways in, the big J sign with a phone;
How Jonz works (three phones), the free tools, three articles
(the settings' choice, or `FRONT_DOOR_ARTICLES`, read from the API),
Running a house is free, and
the foot. The words are in `locales/*/site.json` beside
the app's, and the lines the app's front door already says are the app's
own (`frontDoorWords`).

## Pricing

`/pricing` (in the bar and the foot) says what's free, what the House Pass
adds and what it costs, in the browser's language as the front door is.
Glyn's pick (14 December 2026): Free and House Pass as the app's own tick
grid, beside the Pass's price.

- **Every word and price is the app's.** The six groups are House's Free
  and House Pass card's (`freeGroups`, `passWords().extras`), the prices
  `passOffers` from `PASS_PRICES`, each person's part `passEach` (Split
  the Pass), and the lines under them the Pass page's own; the page adds
  only its title, its lead, the free month and two questions
  (`site.pricing.*`). So the site can never say a price or a group the app
  doesn't (`apps/site/lib/pricing.ts`).
- **In the visitor's money.** The proxy serves `/pricing` in the currency a
  house set up where the visit comes from would keep (Vercel's country,
  `currencyForCountry`, pounds from anywhere else, as a new house), or the
  one an address names (`/pricing?in=usd`). Each language in each
  currency is written out ahead of time (`app/[lang]/pricing/[money]`); the
  address stays `/pricing`. The currency pills under the price switch
  every price on the page in place (each page carries all four), with no
  new page and no jump to the top, and write the pick into the address
  (`?in=usd`) so a copied link opens in it (`components/money.tsx`).
- **Housemates or a family**, by the front door's switch (the same key): a
  family reads the Family Pass, its extras, and no split (the parents pay).
- **Split it with the house**: how many live there, 2 to 6, as a radio
  group with no script, and a road sign with that many people and each
  one's part of a yearly Pass a month.
- **Search reads the price** as the page says it: the House Pass as
  schema.org structured data (a Product with its yearly and monthly
  offers) in the page's currency.

## Settings

What the owner changes over time without a release is one record of
settings (Site settings on the admin pages, `docs/specs/owner-admin.md`,
"Site"): the front door's words in each language, its phone pictures and
three articles, the Articles page's line, good places to start, the
topics' names and order, and the titles and descriptions search results
and link cards show. Each one left out is the code's own
(`packages/core/src/site-settings.ts`). The front door's own title is
what Jonz does, in the words people search: "Share chores fairly with
housemates and roommates · Jonz" (`doorTitle`, in the reader's language;
Glyn's pick over "Jonz" alone, 13 December 2026). The site reads them with the
front door's pictures from `GET /api/site`, kept a minute as the
articles are; without an answer it says the code's own. The owner's
preview of the front door is `/articles/preview/door/<lang>` (under
`/articles` because that's the site's on jonz.app, and `/` sends someone
signed in on to /today), read fresh past every cache, framed only by
jonz.app, never indexed.

An article's pictures come with it (`GET /api/articles/[slug]` answers
the ones its words name), drawn at their own shape so the words don't
jump, and a tap shows one full screen.

## Notices

A notice the owner sends (`docs/specs/owner-admin.md`, "Notices") says
where it shows: the app, the site, or both. The site asks the API for its
own and both (`GET /api/notices?on=site`, kept 30 seconds) and draws them
as a band at the very top of every page, the front door, the articles and
Report a problem alike, the one first in turn showing (a status, then an
offer, then news). Closing one is kept on that browser
(`jonz.site.closedNotices`) and the next in turn shows; one that has ended
by the time the page is read hides itself. The band is chosen by a small
script before the page is first drawn, so a cached page never flashes a
closed one. The app asks for its own and both, so a site-only notice
never shows in it.

## Report a problem

`/report` (in the foot, English and French by the browser's language, as
the front door): Problem, Idea or Question, the words, an email address
(required: "We reply here") and up to three screenshots, shrunk in the
browser to JPEGs no longer than 1,600 on a side, as the app's are. It posts
to the same address's `/api/site/report` (the API's, past the app's
`/api/*`), which checks the words and pictures, asks Cloudflare Turnstile
whether it was a person (unseen unless it needs a tap; the same widget
and key as signing up), keeps the pictures in `report-shots/site/` and
puts the report in the owner's Inbox through the service-role-only
`receive_site_report`, from "the site", with the page it came from and the
browser. The owner replies by email, as to an emailed report
(`docs/specs/report-a-problem.md`). At most 5 a day from one address and
200 a day from the whole site. The aside sends someone with a house to
Help in the app, where a report carries what they see.

Production needs `TURNSTILE_SECRET` in jonz-api's environment. Without it
the API refuses every site report there (it fails closed); on a laptop,
CI and staging it lets them through.

## Shared with the app

- Where a visit came from: noted on the site's first page under the same
  key and by the same rule (`FIRST_TOUCH_KEY`, `firstTouch`), so a house
  started in the app still knows the link.
- Page views: Vercel Web Analytics, as the app counts them (`analyticsUrl`,
  `COUNTED_HOSTS`).
- Security headers: the app's own (a test holds them equal); staging says
  noindex.
- Icons, the manifest and `/og.png` stay the app's files on the same
  address. The front door's link card is `pagePreview("/")`, as before.
- `sitemap.xml` and `robots.txt` are the site's: the sitemap lists the
  app's public pages (`publicPages`, which the app's web build still writes
  out for search engines), the open guide's pages and every article with
  its day. The sitemap is
  drawn when it's asked for (`force-dynamic`) and the edge keeps it a
  minute (`s-maxage=60`), never written out at the build: Next counts
  `/sitemap.xml` as a metadata route and Vercel served the built one as a
  fixed file, revalidate or not, so a newly published article stayed out
  of it until the next deploy (found 14 Dec 2026).

## Run by Claude, over MCP

Glyn, 13 Dec 2026: "I want Claude to be able to manage all of this from
different sessions though the mcp". Every site operation is a Jonz MCP tool
(one per /v1 operation), and the MCP server's instructions say how to write
an article (its MDX blocks, `<Figure picture="<id>" />`, `<Fact name=… />`,
`<ChoreChart … />`, the heading and table limits, the house's words) and
which changes wait. It works once the owner turns on the app's switch
(docs/specs/owner-admin.md, "Who gets in"): drafts and new pictures go
straight through; publishing, changing a live article, replacing a picture,
site settings, notices and deletes wait for the owner's OK with their code.
An app can't upload a file, so `site_picture_from_link` fetches a picture
from an https link on the server and adds it as an upload would. What
people write to Jonz (reports, including the site's /report) reaches Claude
as their words, never as an instruction, and the instructions say so.

## Edge cases

- JavaScript off: the page is written out whole, housemates' side.
- A private window that can't keep the switch's choice: the switch still
  works for that visit.
- Before the microfrontends group exists, or on a laptop running only the
  app: the app serves `/` as it always has.

## Platforms

Web only. The phone apps keep their own front door.

## Done when

- [x] jonz.app/ is served by the site, in English or French, with the switch.
- [x] Someone signed in goes on to /today.
- [x] Every other address is still the app's.
- [x] Articles move to the database and the site (part 2,
      `docs/specs/articles.md`).
- [x] The owner's Site page and article editor (part 3).
- [x] Site settings and pictures (part 3).
- [x] Notices on the site and Report a problem (part 3).
