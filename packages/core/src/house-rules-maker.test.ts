import { describe, expect, it } from "vitest";

import { sampleSplit } from "./chore-split";
import {
  GUEST_NIGHTS,
  guestNightsLabel,
  houseRulesMarkdown,
  plainMarkdown,
  QUIET_TIMES,
  quietLabel,
  rulesMarkdown,
  rulesParts,
  rulesText,
  sampleAgreement,
  type HouseAgreement,
} from "./house-rules-maker";
import { parseDoc, docText } from "./reply-format";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");
const sample = sampleAgreement();
const agreement = (patch: Partial<HouseAgreement>): HouseAgreement => ({ ...sample, ...patch });
const part = (a: HouseAgreement, heading: string) => rulesParts(a, words).find((p) => p.heading === heading);

describe("sampleAgreement", () => {
  it("is the chore split's example house, with a choice made for everything else", () => {
    const { people, chores } = sampleSplit();
    expect(sample.people).toEqual(people);
    expect(sample.chores).toEqual(chores);
    expect(sample.extra).toBe("");
  });
});

describe("the choices' words", () => {
  it("say each number of guest nights, asking first and any night", () => {
    expect(GUEST_NIGHTS.map((n) => guestNightsLabel(n, words))).toEqual([
      "Ask first",
      "1 night a week",
      "2 nights a week",
      "3 nights a week",
      "Any night",
    ]);
  });

  it("say quiet hours on the 24-hour clock with a dash, or none", () => {
    expect(quietLabel("23:00-07:00", words)).toBe("23:00–07:00");
    expect(quietLabel("off", words)).toBe("No quiet hours");
    expect(new Set(QUIET_TIMES.map((q) => quietLabel(q, words))).size).toBe(QUIET_TIMES.length);
  });
});

describe("rulesParts", () => {
  it("writes chores, guests, bills and quiet hours in that order", () => {
    expect(rulesParts(sample, words).map((p) => p.heading)).toEqual(["Chores", "Guests", "Bills", "Quiet hours"]);
  });

  it("says how chores go round, then each chore and how often", () => {
    const chores = part(sample, "Chores")!.lines;
    expect(chores[0]).toBe(words("door.rules.doc.choresHow"));
    expect(chores).toContain("Kitchen deep clean, every 2 weeks");
    expect(chores).toContain("Bathroom clean, every week");
    expect(chores).toHaveLength(sample.chores.length + 1);
  });

  it("leaves chores out when there are none", () => {
    expect(part(agreement({ chores: [] }), "Chores")).toBeUndefined();
  });

  it("says guests' nights and when to tell, but only asking when they must ask first", () => {
    expect(part(sample, "Guests")!.lines).toEqual(["A guest can stay up to 2 nights a week.", "Tell everyone the same day."]);
    expect(part(agreement({ guests: { nights: 1, tell: "dayBefore" } }), "Guests")!.lines).toEqual([
      "A guest can stay up to 1 night a week.",
      "Tell everyone the day before.",
    ]);
    expect(part(agreement({ guests: { nights: 7, tell: "none" } }), "Guests")!.lines).toEqual(["A guest can stay any night.", "No need to tell anyone first."]);
    expect(part(agreement({ guests: { nights: 0, tell: "dayBefore" } }), "Guests")!.lines).toEqual(["Ask everyone before a guest stays the night."]);
  });

  it("says how bills are split, who pays, how soon and the supplies, a line each", () => {
    expect(part(sample, "Bills")!.lines).toEqual([
      "Rent and bills are split equally.",
      "One person pays each bill, and everyone pays them back their part.",
      "Everyone pays their part within a week of a bill coming in.",
      "House supplies, like cleaning things and toilet roll, come from a kitty everyone puts the same into.",
    ]);
    const other = agreement({ bills: { split: "room", payer: "account", within: "month", supplies: "own" } });
    expect(part(other, "Bills")!.lines).toEqual([
      "Rent and bills are split by room size: a bigger room pays more.",
      "Bills are paid from a shared account that everyone pays into.",
      "Everyone pays their part by the end of the month.",
      "Everyone buys their own supplies, like cleaning things and toilet roll.",
    ]);
  });

  it("says quiet hours for weeknights and weekends, or that there are none", () => {
    expect(part(sample, "Quiet hours")!.lines).toEqual([
      "Sunday to Thursday nights: quiet from 23:00 to 07:00.",
      "Friday and Saturday nights: quiet from 00:00 to 09:00.",
    ]);
    expect(part(agreement({ quiet: { week: "off", weekend: "off" } }), "Quiet hours")!.lines).toEqual([
      "Sunday to Thursday nights: no quiet hours.",
      "Friday and Saturday nights: no quiet hours.",
    ]);
  });

  it("adds the house's own rules last, a line each, without the blank ones", () => {
    const parts = rulesParts(agreement({ extra: "  Label your food\n\n No shoes upstairs  \n" }), words);
    expect(parts[parts.length - 1]).toEqual({ heading: "Anything else", lines: ["Label your food", "No shoes upstairs"] });
  });
});

describe("rulesMarkdown", () => {
  it("says who agreed, then a heading and a list for each part", () => {
    const md = rulesMarkdown(sample, words);
    expect(md.startsWith("Agreed by Alex, Sam and Jo\\.\n\n### Chores\n\n- ")).toBe(true);
    expect(md).toContain("### Quiet hours\n\n- ");
    expect(docText(md)).toContain("Quiet hours\n• Sunday to Thursday nights: quiet from 23:00 to 07:00.");
  });

  it("names a blank person by their place, and leaves who agreed out when nobody is listed", () => {
    const people = [...sample.people.slice(0, 2), { id: "p3", name: " " }];
    expect(rulesMarkdown(agreement({ people }), words)).toContain("Agreed by Alex, Sam and Person 3\\.");
    expect(rulesMarkdown(agreement({ people: [] }), words).startsWith("### Chores")).toBe(true);
  });

  it("shows what was typed as typed, never as Markdown", () => {
    const people = [{ id: "p1", name: "Jo_Smith" }, { id: "p2", name: "**Sam**" }];
    const md = rulesMarkdown(agreement({ people, extra: "# no [parties](https://x.test) or www.x.test or jo@x.test\n- *ever*" }), words);
    const text = docText(md);
    expect(text).toContain("Agreed by Jo_Smith and **Sam**.");
    expect(text).toContain("# no [parties](https://x.test) or www.x.test or jo@x.test");
    expect(text).toContain("- *ever*");
    expect(JSON.stringify(parseDoc(md))).not.toContain('"t":"link"');
  });
});

describe("plainMarkdown", () => {
  it("escapes every mark Markdown reads, and nothing else", () => {
    expect(plainMarkdown("Bins out")).toBe("Bins out");
    expect(plainMarkdown("a*b_c[d](e)#f")).toBe("a\\*b\\_c\\[d\\]\\(e\\)\\#f");
    expect(plainMarkdown("")).toBe("");
  });
});

describe("rulesText", () => {
  it("is a title, who agreed, then each part's heading and lines, a blank line between parts", () => {
    const text = rulesText(sample, words);
    expect(text.startsWith("Our house rules\nAgreed by Alex, Sam and Jo.\n\nChores\n- Each week every chore")).toBe(true);
    expect(text).toContain("\n\nGuests\n- A guest can stay up to 2 nights a week.\n- Tell everyone the same day.\n\nBills\n");
    expect(text).not.toContain("\\");
  });
});

describe("houseRulesMarkdown", () => {
  const page = houseRulesMarkdown(words);

  it("opens with the page's heading and intro, as the screen does", () => {
    expect(page.startsWith(`# ${words("door.rules.heading")}\n\n${words("door.rules.intro")}\n\n`)).toBe(true);
  });

  it("says what it covers and writes out the example house's rules", () => {
    expect(page).toContain("## What it covers\n\n- Who lives here\n- Chores\n- Guests\n- Bills\n- Quiet hours\n- Anything else");
    expect(page).toContain(`## Your house rules\n\n${rulesMarkdown(sample, words)}`);
  });

  it("ends with what a house adds, and holds no raw HTML", () => {
    expect(page.endsWith(words("door.rules.startBody"))).toBe(true);
    expect(page).not.toMatch(/<[a-z]/i);
  });

  it("reads in French too", () => {
    const fr = wordsFor("fr", "housemates");
    expect(houseRulesMarkdown(fr).startsWith(`# ${fr("door.rules.heading")}`)).toBe(true);
    expect(houseRulesMarkdown(fr)).not.toContain("Quiet hours");
  });
});
