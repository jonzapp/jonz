import { freeGroups, PASS_PRICES, passWords, wordsFor } from "@app/core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Split } from "@/components/pricing";
import { moneyOfSlug, moneySlug, pricingData, pricingMoney, pricingPage, pricingPages } from "@/lib/pricing";

describe("the pricing page's words", () => {
  const page = pricingPage("en", "USD");

  it("lists the same groups as House's Free and House Pass card, free ones first, the Pass ticking all", () => {
    const words = wordsFor("en", "housemates");
    const groups = [...freeGroups(words), ...passWords("housemates", words).extras];
    expect(page.sides.housemates.rows.map((r) => r.title)).toEqual(groups.map((g) => g.title));
    expect(page.sides.housemates.rows.map((r) => r.free)).toEqual([true, true, true, false, false, false]);
  });

  it("gives a family the Family Pass and its own extras", () => {
    const family = page.sides.family;
    expect(family.name).toBe("Family Pass");
    expect(family.rows.map((r) => r.key)).toEqual(["fair", "honest", "setup", "pocket", "kids", "proof", "help"]);
    expect(family.freeMonth).toContain("Every new family");
  });

  it("says the Pass's prices as the Pass page does, the yearly amount apart from what it's for", () => {
    const pass = page.sides.housemates;
    expect(pass.yearly.big).toEqual({ amount: "$39.99", unit: "a year" });
    expect(pass.yearly.meta).toBe("About $3.33 a month");
    expect(pass.monthly.price).toBe("$4.99 a month");
    expect(pricingPage("fr", "EUR").sides.housemates.yearly.big.unit).toBe("par an");
    expect(pricingPage("en", "GBP").sides.housemates.yearly.big.amount).toBe("£29.99");
  });

  it("works out each person's part of a yearly Pass for 2 to 6, rounded down as Split the Pass does", () => {
    expect(page.split.sizes.map((s) => [s.n, s.each])).toEqual([
      [2, "$1.66"],
      [3, "$1.11"],
      [4, "$0.83"],
      [5, "$0.66"],
      [6, "$0.55"],
    ]);
    expect(page.split.sizes[2].line).toContain("for the 4 of you");
  });

  it("offers every currency, each with the name an address gives it (?in=usd)", () => {
    expect(page.currency.choices.map((c) => [c.label, c.slug])).toEqual([
      ["£ GBP", "gbp"],
      ["$ CAD", "cad"],
      ["$ USD", "usd"],
      ["€ EUR", "eur"],
    ]);
    expect(page.currency.choices.map((c) => moneyOfSlug(c.slug))).toEqual(page.currency.choices.map((c) => c.code));
  });

  it("comes in every currency at once, so the pills switch the prices in place", () => {
    const pages = pricingPages("en");
    expect(Object.keys(pages)).toEqual(["GBP", "CAD", "USD", "EUR"]);
    expect(pages.USD).toEqual(page);
    expect(pages.GBP.sides.housemates.yearly.big.amount).toBe("£29.99");
    expect(pages.EUR.split.sizes[2].each).toBe("€0.83");
  });

  it("asks for a free Pass by email, as the Pass page does", () => {
    expect(page.fair.askFree.href).toBe("mailto:support@jonz.app?subject=Free%20House%20Pass");
  });
});

describe("Split it with the house", () => {
  // Glyn, 19 Dec 2026 ("This looks bad"): on an iPhone, "People in the
  // house" sat on the ink box's top edge. Safari draws a fieldset's legend
  // on its edge whatever the CSS says, so the sizes are named as the chore
  // chart's are: a line inside the box, which names the radio group.
  const html = renderToStaticMarkup(createElement(Split, { pages: pricingPages("en"), first: "GBP" }));

  it("names the sizes with a line inside their ink box, never a legend on its edge", () => {
    expect(html).not.toContain("<legend");
    const label = html.match(/<span id="([^"]+)" class="small muted">People in the house<\/span>/);
    expect(label).not.toBeNull();
    expect(html).toContain(`class="sizepick canvas" role="radiogroup" aria-labelledby="${label?.[1]}"`);
  });

  it("still offers 2 to 6 as radios, 4 picked to start", () => {
    expect(html.match(/type="radio" name="people"/g)).toHaveLength(5);
    expect(html).toMatch(/checked="" value="4"/);
  });
});

describe("the currency an address names", () => {
  it("reads each of Jonz's four, in any case, and nothing else", () => {
    expect(moneyOfSlug("gbp")).toBe("GBP");
    expect(moneyOfSlug("EUR")).toBe("EUR");
    expect(moneyOfSlug("yen")).toBeNull();
    expect(moneyOfSlug(null)).toBeNull();
    expect(moneySlug("CAD")).toBe("cad");
  });

  it("picks the chosen one, else the country's, else pounds", () => {
    expect(pricingMoney("usd", "GB")).toBe("usd");
    expect(pricingMoney(null, "FR")).toBe("eur");
    expect(pricingMoney("nope", null)).toBe("gbp");
  });
});

describe("the House Pass as structured data", () => {
  it("names its two offers at the list price in the page's currency, with nothing that could close the script tag", () => {
    const data = JSON.parse(pricingData("en", "GBP"));
    expect(data["@type"]).toBe("Product");
    expect(data.offers.map((o: { price: string; priceCurrency: string }) => [o.price, o.priceCurrency])).toEqual([
      [(PASS_PRICES.GBP.yearly / 100).toFixed(2), "GBP"],
      [(PASS_PRICES.GBP.monthly / 100).toFixed(2), "GBP"],
    ]);
    expect(pricingData("fr", "EUR")).not.toContain("<");
  });
});
