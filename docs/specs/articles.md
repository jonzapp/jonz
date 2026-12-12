# Articles

## What it does

jonz.app/articles is a list of plain answers to what people who share a
house ask search engines and AI assistants: how to split chores fairly, a
cleaning checklist, the bins, a housemate who's away or doesn't do their
share, putting money on chores, a housemate agreement, a fair chore chart
for 2 to 6 housemates, and Jonz compared with Flatastic, Sweepy and Tody.
Each article has its own address, answers the question in its first
paragraph, says when it was written (or when its facts were checked), and
ends with how Jonz does it. Anyone can read them, signed in or not.

Marketing plan B's guides and comparisons (12 December 2026), and step 2 of
the search and AI answers strategy: one page per question, in the words
people search with, first-hand where it can be (the chore charts are worked
out by the same deal as the free chore split).

## Inputs and outputs

- The words are in `packages/core/src/article-*.ts`, one function per
  article, each a `LegalPage` (date, lead, sections in Markdown) with its
  `slug`, `about` (search results and a pasted link's card), `name` and
  `meta` (its row in the list, one line each) and `group`. English only,
  as Help and the policies are. `article-list.ts` lists them in order.
- The numbers they quote are a new house's, in dollars, from
  `DEFAULT_RULES` and `PASS_PRICES` (`articleFacts`), as the open guide's
  are. The chore charts are `splitChores` on a sample house of each size,
  so a change to the deal changes the charts with it.
- Public pages: `/articles` and each `/articles/<slug>` are in
  `publicPages`, so the web build writes their words into the HTML, they
  are in sitemap.xml (each with its `lastmod`, the day in `on`; pages that
  don't know when they changed have none), and every public page's foot
  links to the list.
  `share.ts` gives each its own card when a link is pasted.
- Screens: `app/articles/index.tsx` and `app/articles/[slug].tsx`, drawn
  by `components/articles/`. On a phone the list pushes each article. On a
  laptop the article opens beside the list (layout.md, "A page a phone
  pushes from a list opens beside the list on a laptop"), the first to
  start, and stays at its own address: clicking another moves the address
  to it, so the address people copy and search engines know is always the
  article's.

## Edge cases

- An unknown slug is the not-found page.
- Every table keeps to three short columns, so it reads on a 320 phone; a
  section heading is one line at 320, as Help's longest is.
- Copy follows the house's words: never "chore app" or "rota", no
  exclamation marks, no emoji (`articles.test.ts`). Articles say
  housemates, as people search, and are exempt in `family-words.test.ts`.
- Every internal link goes to a public page or to signing in.
- The comparison is dated ("Checked ..."): check the other apps' listings
  again each month and change the date when anything changes.

## Platforms

The same on iOS, Android and the web; only the web is written out for
search engines.

## Done when

- [x] /articles lists 13 articles in three groups, each opening its page.
- [x] Each article reads on a 320 phone and beside the list on a laptop,
      Day and Night.
- [x] The web build writes every article's words, title, line and
      canonical address into its own file, and lists it in sitemap.xml.
