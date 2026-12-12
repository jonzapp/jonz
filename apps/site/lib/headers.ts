/**
 * The headers every page gets: the app's own (apps/client/vercel.json, which
 * tests/unit/headers.test.ts holds this list to). The CSP carries only
 * `frame-ancestors`, as the app's does.
 */
export const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
];

/**
 * The owner's previews: an article's (/articles/preview/<id>), which the
 * editor shows in a frame beside the words, and the front door's
 * (/articles/preview/door/<lang>), beside Site settings. Both are on
 * jonz.app itself, so jonz.app may frame them; nothing else may. Never in
 * search results.
 */
export const PREVIEW_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

/** Where search engines are told to stay out: staging is for trying things out. */
export const STAGING_HOST = "staging.jonz.app";
