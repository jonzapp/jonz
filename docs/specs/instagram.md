# Jonz's weekly Instagram post

## What it does

Once a week Jonz's Instagram gets a post made from one of the site's
published articles: pictures to swipe through (the article's road sign and
title, its short answer, one or two of its diagrams, then what Jonz does)
and a caption. Claude drafts it in the project thread every Monday, Glyn
looks at it there, and it goes out only once he has approved it with his
code, like anything else that goes live.

Glyn's ask, 14 Dec 2026: "Could we automate these kind of posting things
weekly which I review in Claude with scheduled stuff", then "Yes, build it"
on the card. The looks were drawn for him to pick
(https://claude.ai/artifact/9Z6xFsyEnKDyVfLjcwwBpa): A pavement, B ink, C
a road-sign cover. This builds C with six pictures to swipe, the
recommended options, while his picks are open.

Part of the marketing plan's B, "Be the answer" (Reels reach further for
small accounts; a carousel is the start, as each one comes from an article
we already have).

## Inputs and outputs

- **A post** (`instagram_posts`, read and written only through the owner's
  functions): the published article it's made from (`page_id`), what each
  picture shows (`slides`, core `InstagramSlide`), the caption (at most
  2,200 characters, 30 hashtags), and its state: `draft`, `posted` (with
  Instagram's id, link and when) or `failed` (with Instagram's reason, to
  try again).
- **Its pictures** (core `InstagramSlide`, 2 to 10, 1080 x 1350 JPEGs):
  - `cover`: the article's road sign and title on a whole amber plate, with
    an optional short `line`. Always first.
  - `steps`: kicker, heading, 1 to 4 numbered steps, an optional foot.
  - `diagram`: kicker, heading, an optional lead, and one of the articles'
    diagrams (`effort-scale`, `turns-vs-points`, `month-evens-out`) for 2 to
    6 housemates, with the numbers core works out for the site, so a post
    and its article always agree.
  - `jonz`: what Jonz does, over a phone picture (`today`, `ask`, `family`)
    on an ink panel, and "jonz.app, Link in bio". Always last.
  - `instagramProblems` holds the words to the articles' rules: no "chore
    app", no "rota", no exclamation marks, no emoji.
- **Operations** (all `site:write` for writing, the owner's and not
  support's; `admin:read` for reading):
  - `save_instagram_post`: a new draft (postId null) or a change. Only from
    a published article, not a guide page (`page_not_published`); a post that's out can't
    change (`instagram_post_out`); a changed post is a draft again.
  - `delete_instagram_post` (waits for the owner's code): a post that isn't
    out.
  - `post_to_instagram` (waits for the owner's code): the database takes the
    post, holding it until the operation ends so it can't go out twice, and
    logs it; the API (`lib/moves/instagram.ts`) sends it: a container per
    picture, the carousel with the caption, waiting until Instagram has
    them ready (at most 30 seconds), then publishing it. It answers
    `{ state, permalink, failure }`: a refusal is kept as `failed`, not
    thrown, so the record of it isn't rolled back.
  - `owner_instagram_posts_page`, `owner_instagram_post`: the posts, the
    last changed first, and one in full.
- **The pictures' address**: `GET /api/instagram/<postId>/<n>?v=<last
  change>` on jonz.app (a system route), drawn by Satori from the post and
  its article. Instagram fetches each from there; anyone with the post's id
  can see them.
- **The token**: `INSTAGRAM_TOKEN` in jonz-api's environment (Instagram API
  with Instagram Login, generated on the Meta app's dashboard). Tokens last
  60 days, so once one is a week old the API renews it and keeps the new one
  in `instagram_tokens` (server only). The kept one is tried first, then
  `INSTAGRAM_TOKEN`, so a new token in the environment takes over when the
  kept one stops working.

## The week

1. Monday morning (CST), a scheduled task wakes Claude in the project
   thread. It picks an article that hasn't been posted lately
   (`owner_instagram_posts_page`), writes the pictures and caption, saves the
   draft over the Jonz MCP (Admin pages for Claude on), draws the pictures
   with the same code (`npm run instagram:pictures -w apps/api -- post.json
   out/`, which needs no database or network) and shows them with the
   caption in the thread.
2. Glyn says what to change, or OK.
3. Claude calls `post_to_instagram`; Jonz answers with the approval link;
   Glyn approves with his code; Claude calls it again and it goes out, and
   Claude replies with the post's link.

## Edge cases

- No token: the post is kept as failed, "Jonz's Instagram isn't set up yet",
  and nothing is sent.
- Instagram refuses a picture or the caption, or takes too long: failed,
  with Instagram's words; change it (or not) and post again.
- A token that no longer works (code 190, a changed password): the next one
  is tried; with none left, failed.
- The article is archived after the post is drafted: the draft stays, and
  drawing still works (the cover needs only its slug and title). An article
  with a post can't be deleted.
- A post Instagram took but whose record didn't save (the request ended
  between the two) would show as a draft: check Instagram before posting it
  again.

## Platforms

Server only: nothing in the app. The owner sees the posts over MCP (and in
the audit log); an Instagram page in the admin pages can come later.

## Done when

- [x] The owner drafts, changes and deletes a post; support only reads it;
      a housemate can't.
- [x] Posting sends the pictures and caption and keeps the link, or why it
      failed; one that's out can't be changed, deleted or posted again.
- [x] The token renews itself and falls back to the environment's.
- [x] Each picture draws as a 1080 x 1350 JPEG at its public address.
- [ ] Glyn's one-time setup done (professional account, Meta app, token in
      jonz-api, Admin pages for Claude on) and the first post out.
