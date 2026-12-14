import { OPEN_GUIDE_PATH, PRICING_PATH, SIGNED_IN_COOKIE, SITE_REPORT_PATH, siteLanguage, topicOfSlug } from "@app/core";
import { NextResponse, type NextRequest } from "next/server";

import { pricingMoney } from "@/lib/pricing";

// Before a page is served (docs/specs/site.md): someone signed in on this
// browser goes from the front door straight on to /today, as the app always
// sent them, and from the open guide to their house's own; everyone else
// reads the front door, Report a problem, Pricing or the guide in their
// browser's language, Pricing in the money a house there would keep. The
// address they see stays as it was.

/** /guide or /guide/<page>, and that page's address as written. */
const GUIDE = new RegExp(`^${OPEN_GUIDE_PATH}(?:/([^/]+))?$`);

/** The open guide: a house's own for someone signed in; an old address (fair_shares) moved to its new one (fair-shares). */
function guide(request: NextRequest, slug: string | undefined, lang: string): NextResponse {
  const to = (path: string, status: 307 | 308) => NextResponse.redirect(new URL(path, request.url), status);
  if (request.cookies.has(SIGNED_IN_COOKIE)) {
    const topic = slug ? topicOfSlug(slug) : null;
    return to(topic ? `/house/guide/${topic}` : "/house/guide", 307);
  }
  if (slug?.includes("_")) return to(`${OPEN_GUIDE_PATH}/${slug.replace(/_/g, "-")}`, 308);
  const page = request.nextUrl.clone();
  page.pathname = `/${lang}${OPEN_GUIDE_PATH}${slug ? `/${slug}` : ""}`;
  return NextResponse.rewrite(page);
}

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const door = pathname === "/";
  if (door && request.cookies.has(SIGNED_IN_COOKIE)) return NextResponse.redirect(new URL("/today", request.url));
  const lang = siteLanguage(request.headers.get("accept-language"));
  const guided = GUIDE.exec(pathname);
  if (guided) return guide(request, guided[1], lang);
  const page = request.nextUrl.clone();
  if (pathname === PRICING_PATH) page.pathname = `/${lang}${PRICING_PATH}/${pricingMoney(searchParams.get("in"), request.headers.get("x-vercel-ip-country"))}`;
  else page.pathname = `/${lang}${door ? "" : SITE_REPORT_PATH}`;
  return NextResponse.rewrite(page);
}

export const config = { matcher: ["/", "/report", "/pricing", "/guide", "/guide/:slug"] };
