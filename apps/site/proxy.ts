import { SIGNED_IN_COOKIE, siteLanguage } from "@app/core";
import { NextResponse, type NextRequest } from "next/server";

// Before a page is served (docs/specs/site.md): someone signed in on this
// browser goes from the front door straight on to /today, as the app always
// sent them; everyone else reads the front door in their browser's language.
// The address they see stays as it was.

export function proxy(request: NextRequest) {
  if (request.cookies.has(SIGNED_IN_COOKIE)) return NextResponse.redirect(new URL("/today", request.url));
  const page = request.nextUrl.clone();
  page.pathname = `/${siteLanguage(request.headers.get("accept-language"))}`;
  return NextResponse.rewrite(page);
}

export const config = { matcher: "/" };
