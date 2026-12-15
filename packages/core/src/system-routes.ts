// The API's routes that aren't one person's operation (people's are all on
// /v1, in OPERATIONS): apps/api/tests/unit/operations.test.ts holds the
// routes on disk to this list.

/**
 * API routes that aren't one person's operation: each says what calls it
 * and how it proves who it is.
 */
export const SYSTEM_ROUTES = {
  "GET /api/[...path]": "Unknown API paths: a JSON 404",
  "POST /api/[...path]": "Unknown API paths: a JSON 404",
  "PUT /api/[...path]": "Unknown API paths: a JSON 404",
  "PATCH /api/[...path]": "Unknown API paths: a JSON 404",
  "DELETE /api/[...path]": "Unknown API paths: a JSON 404",
  "GET /api/cron/tick": "Vercel Cron, with CRON_SECRET: closes weeks, deals, sends due pushes and emails",
  "POST /api/cron/tick": "Vercel Cron, with CRON_SECRET: closes weeks, deals, sends due pushes and emails",
  "POST /api/stripe/webhook": "Stripe, signed: House Pass payments",
  "POST /api/email/inbound": "Resend, signed (Svix): replies to report emails",
  "POST /api/apple/events": "Apple, signed: someone stopped using Sign in with Apple with Jonz, or deleted their Apple account",
  "POST /api/push-actions": "A notification's button, with a one-use token in the push",
  "GET /api/invites/[code]": "Anyone: the house an invite link is for, as its link preview names it",
  "GET /api/notices": "Anyone: the notices that are on",
  "GET /api/offer/[code]": "Anyone: what a promotion link offers",
  "GET /api/share/[[...path]]": "Anyone: the link preview for an invite or an offer",
  "GET /api/articles": "Anyone: the published articles, for the site (or those a search matches)",
  "GET /api/articles/[slug]": "Anyone: a published article, or where an old address moved to",
  "GET /api/articles/preview/[id]": "Anyone with its id: an article as the editor had it, kept an hour, for the site to draw",
  "GET /api/guide": "Anyone: the guide's published pages in a language, for the app's guide and the site's open guide",
  "GET /api/site": "Anyone: the site's settings and the pictures they name, for the site",
  "POST /api/site/report": "Anyone, past the bot check: a report from the site's /report page, into the Inbox",
  "GET /api/instagram/[postId]/[picture]": "Anyone with the post's id (Instagram, as it posts it): one of an Instagram post's pictures, as a JPEG",
} as const;
