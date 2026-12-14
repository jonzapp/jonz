import { APP_NAME, CURRENCIES, pagePreview, PRICING_PATH, SITE_LANGUAGES, type SiteLanguage } from "@app/core";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";

import { ForKind, KindSwitch } from "@/components/door-kind";
import { Foot } from "@/components/foot";
import { PageTop, StartButton } from "@/components/page-top";
import { Plans, Questions, Split } from "@/components/pricing";
import { readArticlesOrNone, readSite } from "@/lib/api";
import { siteFoot, siteNav, startWays } from "@/lib/front-door";
import { SITE_VIEWPORT, siteHead } from "@/lib/head";
import { moneyOfSlug, moneySlug, pricingData, pricingPage, pricingPages } from "@/lib/pricing";

type Props = { params: Promise<{ lang: string; money: string }> };

/** Every language in every currency, written out ahead of time; proxy.ts picks which one a visit reads. */
export function generateStaticParams() {
  return SITE_LANGUAGES.flatMap((lang) => CURRENCIES.map((currency) => ({ lang, money: moneySlug(currency) })));
}

export const dynamicParams = false;

/** Its title and line, and one address for every currency, so search shows one Pricing. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, money } = await params;
  const page = pricingPage(lang as SiteLanguage, moneyOfSlug(money) ?? "GBP");
  return siteHead({ ...pagePreview(PRICING_PATH), title: `${page.title} · ${APP_NAME}`, description: page.description });
}

export const viewport: Viewport = SITE_VIEWPORT;

export const revalidate = 60;

/**
 * jonz.app/pricing (docs/specs/site.md, "Pricing"): what's free, what the
 * House Pass adds and costs, and what it comes to each when the house
 * splits it, in the visitor's language and the money a house where they are
 * would keep, with the other currencies a tap away (switched in place).
 */
export default async function PricingPage({ params }: Props) {
  const { lang: language, money } = await params;
  const lang = language as SiteLanguage;
  const currency = moneyOfSlug(money);
  if (!currency) notFound();
  const pages = pricingPages(lang);
  const page = pages[currency];
  const ways = startWays(lang);
  const [all, { settings }] = await Promise.all([readArticlesOrNone(), readSite()]);
  return (
    <>
      <PageTop nav={siteNav(lang)} ways={ways}>
        <div className="wrap lhead">
          <div className="ltext">
            <KindSwitch label={page.switchLabel} kinds={page.kinds} />
            <h1 className="display">{page.title}</h1>
            <ForKind housemates={<p className="sub muted">{page.sides.housemates.lead}</p>} family={<p className="sub muted">{page.sides.family.lead}</p>} />
          </div>
        </div>
      </PageTop>
      <main>
        <Plans pages={pages} first={currency} start={<StartButton ways={ways} />} />
        <Split pages={pages} first={currency} />
        <Questions page={page} />
      </main>
      <Foot foot={siteFoot(lang, all, settings)} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: pricingData(lang, currency) }} />
    </>
  );
}
