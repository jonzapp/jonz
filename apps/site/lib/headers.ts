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

/** Where search engines are told to stay out: staging is for trying things out. */
export const STAGING_HOST = "staging.jonz.app";
