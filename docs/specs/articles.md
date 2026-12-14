# Articles

## What it does

jonz.app/articles is a list of plain answers to what people who share a
house ask search engines and AI assistants: how to split chores fairly, a
cleaning checklist, the bins, a housemate who's away or doesn't do their
share, putting money on chores, a housemate agreement, a fair chore chart
for 2 to 6 housemates, and Jonz compared with Flatastic, Sweepy and Tody.
Each article has its own address, answers the question in its first
paragraph, says when it was written, and ends with how Jonz does it.
Anyone can read them, signed in or not.

Marketing plan B's guides and comparisons (12 December 2026), and step 2 of
the search and AI answers strategy: one page per question, in the words
people search with, first-hand where it can be (the chore charts are worked
out by the same deal as the free chore split). They began in the app
(#361) and moved to the site (`apps/site`, `docs/specs/site.md`) so they
load fast and can be written on the owner's admin pages without a release.

## Inputs and outputs

- **The table.** `pages` (migration `20270219090000_articles.sql`, named
  `pages` by `20270302090000_articles_become_pages.sql`; the guide's pages
  joined it in `20270303090000_guide_in_pages.sql`, as `kind` guide, and an
  article is `kind` article, `language` en; the readers and the owner's
  Site page here see only articles):
  `slug` (its address), `old_slugs` (addresses it had before, which
  redirect), `title`, `name` (the words on its sign, 28 letters at most),
  `meta` (its one line in the list, 37), `about` (search results and link
  cards, 160), `topic`, `body` (MDX), `state` (draft, published or
  archived), `written_on`, and `shows_updated` (say "Updated" with the day
  it last changed). Anyone reads the published ones; the owner (with
  `admin:read`) reads every one; only the server writes. The 13 from #361
  are in the migration, published.
- **The words.** MDX: Markdown with tables (GFM), plus the site's blocks.
  A block's settings are words, as JavaScript in the MDX is left out:
  - `<Fact name="stake" />`: a number from the code (`articleFacts`: a new
    house's Stake, late and missed fees, the House Pass, the Stake's worked
    example), so an article never quotes an old one.
  - `<ChoreChart size="4" show="jobs|week|points|spread" week="1" />`: a
    chart worked out by the deal (`chore-charts.ts`, `splitChores` on a
    sample house of each size), so a change to the deal changes the charts.
    `show="month"` draws every size's month with "How many of you?" pills,
    opening on `size`; each size is at its own address in the article
    (`chartAnchor`: #for-3-housemates). The chore chart article
    (`chore-chart-for-housemates`) is the one place it's used: one article
    for 2 to 6, not one a size (13 December 2026).
  - `<Diagram name="turns-vs-points" size="4" />`: a diagram worked out by
    the code (`article-diagrams.ts`) and drawn by the site:
    `effort-scale` (four jobs as signs with their points as blocks),
    `turns-vs-points` (each person's points when taking turns against
    Jonz's deal, with the fair share as a line) and `month-evens-out` (each
    person's month, a block per John in its kind's colour, weeks apart).
    `size` is the sample house, 2 to 6, 4 when left out. The rules' worked
    examples (`article-examples.ts`, each read from the rule it shows):
    `on-call` (the kitchen bin on call), `catch-up` (two weeks away, then
    catching up at the deal's pace), `stake-split` (a month's Stake shared
    out, to the cent as a month closes), `late-and-missed` (a John from due
    to missed), `month-by-kind` (four weeks of the starter list by kind)
    and `sample-agreement` (what the house rules maker writes). An unknown
    name is a problem (`articleProblems`).
  - `<Signpost ways="Chores, shopping and bills: Flatastic | Chores dealt out
    fairly: Jonz" />`: a choice as a signpost, each way "who it suits:
    where it goes", in the article's own words.
  - `<Callout>…</Callout>`.
  - `<Figure picture="<id>" caption="…" />`: one of the site's pictures
    (Pictures on the admin pages, which has the line to copy), drawn at its
    own shape, saying what it shows, full screen when tapped. The article's
    answer carries the pictures its words name. `<Figure src alt caption />`
    still draws a file by its address.
- **The API.** `GET /api/articles` (newest first; `?q=` for a search: in a
  title first, then the name, line or summary, then the words, each with a
  few words around the match) and `GET /api/articles/[slug]` (the article,
  or `movedTo` for an old address, which the site sends on with a 308;
  an old chore chart for one size lands on that size, `movedAnchor`).
  Kept for a minute by Vercel's cache.
- **The site.** `/articles` (12 to a page, a search, topics with counts,
  Newest first or A to Z, Best match when searching; each state its own
  address, `?q=&topic=&sort=&page=`), `/articles/<slug>` (lead, In this
  article, the words, Start beside them on a laptop, three more from the
  same topic first), not found with good places to start (chosen on Site
  settings, else `START_ARTICLES`; never the most read), the RSS feed at `/articles/feed.xml`, and
  every article in `sitemap.xml` with its day. Each page is written again
  at most once a minute (Next's revalidate), so a change shows within two;
  the sitemap is drawn when asked and kept a minute (docs/specs/site.md).
- **Written on the admin pages.** The owner's Site page lists every
  article, drafts too, and writes them: Write, Sharing and Settings, the
  real page beside the editor, publish or save a draft, take one off the
  site, delete one that isn't published (`docs/specs/owner-admin.md`,
  "Site"). `save_page` and `delete_page` need `site:write`; an
  unsaved article is previewed at `/articles/preview/<id>` for an hour.
- **Search engines told.** A save that changes what readers see (an
  article published, changed, moved, archived or put back to a draft)
  sends its address, its old one when it moved, and `/articles` to
  IndexNow (`packages/core/src/indexnow.ts`, `apps/api/lib/indexnow.ts`),
  which passes them to Bing and the other engines taking part, after the
  answer has gone and from production only. The key is public by design:
  `jonz.app/<key>.txt`, in the web build's public files. A draft that
  never showed, and a body changed by a migration, tell nobody; those wait
  for the sitemap (Glyn, 14 December 2026).
- **Link cards.** `share.ts`: an article's own sign (its `name`, its `meta`
  on the plate) drawn by the API at `/api/og/article/<slug>?v=<its day>`;
  the list's and a topic's (`/api/og/articles?topic=&n=`).

- **The standard** (Glyn, 13 December 2026: "apply the same set of
  standards to all articles"). Every article has the answer in its first
  paragraph, a worked example, at least one diagram worked out by the
  code, a "Questions people ask" section, "Doing it in Jonz" with a picture
  of the app (`/site-assets/phones/today.webp`, `ask.webp` or
  `family.webp`), and links to go on to. Ask Jonz on the owner's pages and
  Claude over MCP are told the same.
- **Its picture.** Each card, and the sign at the top of the article,
  carries the article's road-sign pictogram (`articlePicture` in
  `article-signs.ts`, by address; the chore chart shows three people).
  An article the code doesn't know keeps the J.
- **Changing the published words.** Fuller words for articles already
  published go out in a migration that updates each body only where it is
  still the one the code knows (its md5), so the owner's own edits are
  kept; those articles say Updated.

## Edge cases

- An unknown address is the not-found page; an old one redirects (308).
- The API not answering: the list says so with Try again; the front door
  leaves its articles out; the sitemap and feed answer 503 so readers keep
  the last one.
- Every table keeps to three short columns and every heading to one line at
  320 (`articleProblems`, which the db test runs on every published article
  and the admin pages run before publishing).
- Copy follows the house's words: never "chore app" or "rota", no
  exclamation marks, no emoji (`articleProblems`). Articles say housemates,
  as people search. One exception, for searchers: an article written for UK
  readers may say "cleaning rota", the words most British sharers search,
  in its title, its lines (name, meta, about) and its first paragraph, and
  nowhere else (Glyn's pick, 13 December 2026). The check allows it at the
  top of any article; keeping it to UK articles is the writer's part.
- A search's results page is never a search engine's (noindex).
- The comparison is dated ("Checked ..."): check the other apps' listings
  again each month and change the date when anything changes.

## Platforms

Web only, on the site. The phone apps link to it.

## Done when

- [x] The 13 articles are in the database, published, and the app no longer
      has article screens.
- [x] /articles lists them with a search, topics and pages, at 320 and on a
      laptop.
- [x] Each article reads on a 320 phone and beside its contents on a
      laptop, with its own link card.
- [x] sitemap.xml lists the app's public pages and every article.
- [x] Publishing or changing an article tells IndexNow (Bing) at once.
- [x] The owner writes and publishes articles on the admin pages, and sees
      one as it will read before it's published.
- [ ] Pictures in an article are uploaded on the admin pages (part 3).
- [x] Every article meets the standard, with its own diagrams and
      road-sign picture (part 1: How to split chores fairly, the five chore
      charts and the cleaning rota draft; part 2: the bins, time away,
      money, a housemate not doing theirs, the agreement, the checklist and
      the comparison).
