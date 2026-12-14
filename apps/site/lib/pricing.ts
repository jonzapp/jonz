import {
  APP_NAME,
  CURRENCIES,
  CURRENCY_SYMBOL,
  currencyForCountry,
  formatMoney,
  freeGroups,
  HOUSE_KINDS,
  LEGAL,
  PASS_PRICES,
  passAskFreeLink,
  passEach,
  passOffers,
  passWords,
  PRICING_PATH,
  wordsFor,
  type Currency,
  type HouseKind,
  type PassGroup,
  type SiteLanguage,
} from "@app/core";

// What the pricing page says (docs/specs/site.md, "Pricing"), gathered from
// the app's own words and prices (core pass.ts, family.ts, pass-split.ts),
// so the page says the Pass exactly as House and the Pass page do and can't
// drift from them. Each side of the switch (housemates, family) is ready.

/** The house sizes the split shows, and the one picked first. */
const SPLIT_SIZES = [2, 3, 4, 5, 6] as const;
export const SPLIT_FIRST = 4;

/** A currency as an address's last part: /en/pricing/gbp. */
export function moneySlug(currency: Currency): string {
  return currency.toLowerCase();
}

/** The currency an address's last part names, or null. */
export function moneyOfSlug(slug: string | null | undefined): Currency | null {
  return CURRENCIES.find((c) => moneySlug(c) === slug?.toLowerCase()) ?? null;
}

/**
 * The currency Pricing is read in, as an address's last part: the one picked
 * (?in=usd), or the one a house set up where the visit comes from would keep
 * (Vercel's country), as a new house's is.
 */
export function pricingMoney(picked: string | null, country: string | null): string {
  return moneySlug(moneyOfSlug(picked) ?? currencyForCountry(country));
}

/** A price as the page draws it large: the amount, and what it's for ("a year") from the app's own line. */
function bigPrice(line: string, amount: string): { amount: string; unit: string } {
  return { amount, unit: line.replace(amount, "").trim() };
}

/** One side of the page: its Pass's name, lead, groups and questions. */
function side(lang: SiteLanguage, kind: HouseKind, currency: Currency) {
  const words = wordsFor(lang, kind);
  const sign = passWords(kind, words);
  const [yearly, monthly] = passOffers(currency, words);
  const year = formatMoney(PASS_PRICES[currency].yearly, currency, words);
  const groups = (list: PassGroup[], free: boolean) => list.map((g) => ({ key: g.key, title: g.title, meta: g.meta, free }));
  return {
    name: sign.title,
    lead: words("site.pricing.lead"),
    gridLabel: words("house.pass.card.label"),
    freeHead: words("house.pass.card.free"),
    passHead: words("house.pass.card.passHead"),
    promise: sign.promise,
    yearly: { ...yearly, big: bigPrice(yearly.price, year) },
    monthly,
    freeMonth: words("site.pricing.freeMonth"),
    rows: [...groups(freeGroups(words), true), ...groups(sign.extras, false)],
    yes: words("house.pass.card.yes"),
    no: words("house.pass.card.no"),
    questions: [
      { q: words("site.pricing.q.after"), a: words("site.pricing.a.after") },
      { q: words("site.pricing.q.stop"), a: words("house.pass.renewal") },
    ],
  };
}

/** Everything the pricing page says, in this language and currency. */
export function pricingPage(lang: SiteLanguage, currency: Currency) {
  const words = wordsFor(lang, "housemates");
  const money = (minor: number) => formatMoney(minor, currency, words);
  return {
    title: words("site.pricing.title"),
    description: words("site.pricing.description", { yearly: money(PASS_PRICES[currency].yearly), monthly: money(PASS_PRICES[currency].monthly) }),
    switchLabel: words("house.family.switchLabel"),
    kinds: HOUSE_KINDS.map((kind) => ({ kind, label: words(`house.family.forKind.${kind}`) })),
    sides: { housemates: side(lang, "housemates", currency), family: side(lang, "family", currency) },
    currency: {
      label: words("house.rules.currency"),
      choices: CURRENCIES.map((c) => ({ code: c, label: `${CURRENCY_SYMBOL[c]} ${c}`, slug: moneySlug(c) })),
    },
    split: {
      title: words("house.pass.split.title"),
      lead: words("site.pricing.splitLead"),
      people: words("site.pricing.people"),
      eachMonth: words("site.pricing.eachMonth"),
      sizes: SPLIT_SIZES.map((n) => ({ n, each: money(passEach(currency, "yearly", n)), line: words("house.pass.split.offer", { each: money(passEach(currency, "yearly", n)), n }) })),
    },
    questionsTitle: words("site.pricing.questions"),
    fair: {
      money: words("house.pass.money"),
      hardship: words("house.pass.hardship"),
      askFree: { label: words("house.pass.askFree"), href: passAskFreeLink(words) },
      terms: { label: words("house.pass.terms"), href: LEGAL.termsPath },
    },
  };
}

export type PricingPage = ReturnType<typeof pricingPage>;
export type PricingSide = PricingPage["sides"]["housemates"];
export type PricingPages = Record<Currency, PricingPage>;

/** The page in each currency, so the currency pills switch its prices in place. */
export function pricingPages(lang: SiteLanguage): PricingPages {
  return Object.fromEntries(CURRENCIES.map((c) => [c, pricingPage(lang, c)])) as PricingPages;
}

/** A price in minor units as structured data writes it: "39.99". */
function decimal(minor: number): string {
  return (minor / 100).toFixed(2);
}

/**
 * The House Pass as structured data (schema.org's Product with its two
 * offers), so search engines and AI answers read the price as the page says
 * it. Escaped for a script tag: no "<" survives.
 */
export function pricingData(lang: SiteLanguage, currency: Currency): string {
  const words = wordsFor(lang, "housemates");
  const prices = PASS_PRICES[currency];
  const offer = (name: string, minor: number, unit: "ANN" | "MON") => ({
    "@type": "Offer",
    name,
    price: decimal(minor),
    priceCurrency: currency,
    url: `${LEGAL.site}${PRICING_PATH}`,
    priceSpecification: { "@type": "UnitPriceSpecification", price: decimal(minor), priceCurrency: currency, unitCode: unit },
  });
  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${APP_NAME} ${words("house.pass.title")}`,
    description: words("house.pass.lead"),
    brand: { "@type": "Brand", name: APP_NAME },
    offers: [offer(words("house.pass.yearly"), prices.yearly, "ANN"), offer(words("house.pass.monthly"), prices.monthly, "MON")],
  };
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
