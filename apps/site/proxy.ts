import { PRICING_PATH, SIGNED_IN_COOKIE, SITE_REPORT_PATH, siteLanguage } from "@app/core";
import { NextResponse, type NextRequest } from "next/server";

import { pricingMoney } from "@/lib/pricing";

// Before a page is served (docs/specs/site.md): someone signed in on this
// browser goes from the front door straight on to /today, as the app always
// sent them; everyone else reads the front door, Report a problem or Pricing
// in their browser's language, Pricing in the money a house there would
// keep. The address they see stays as it was.

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const door = pathname === "/";
  if (door && request.cookies.has(SIGNED_IN_COOKIE)) return NextResponse.redirect(new URL("/today", request.url));
  const lang = siteLanguage(request.headers.get("accept-language"));
  const page = request.nextUrl.clone();
  if (pathname === PRICING_PATH) page.pathname = `/${lang}${PRICING_PATH}/${pricingMoney(searchParams.get("in"), request.headers.get("x-vercel-ip-country"))}`;
  else page.pathname = `/${lang}${door ? "" : SITE_REPORT_PATH}`;
  return NextResponse.rewrite(page);
}

export const config = { matcher: ["/", "/report", "/pricing"] };
