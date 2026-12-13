import { SIGNED_IN_COOKIE, SITE_REPORT_PATH, siteLanguage } from "@app/core";
import { NextResponse, type NextRequest } from "next/server";

// Before a page is served (docs/specs/site.md): someone signed in on this
// browser goes from the front door straight on to /today, as the app always
// sent them; everyone else reads the front door, or Report a problem, in
// their browser's language. The address they see stays as it was.

export function proxy(request: NextRequest) {
  const door = request.nextUrl.pathname === "/";
  if (door && request.cookies.has(SIGNED_IN_COOKIE)) return NextResponse.redirect(new URL("/today", request.url));
  const page = request.nextUrl.clone();
  page.pathname = `/${siteLanguage(request.headers.get("accept-language"))}${door ? "" : SITE_REPORT_PATH}`;
  return NextResponse.rewrite(page);
}

export const config = { matcher: ["/", "/report"] };
