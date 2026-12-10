import { describe, expect, it } from "vitest";

import { sampleSplit, splitChores } from "./chore-split";
import { splitMarkdown } from "./chore-split-page";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");

describe("splitMarkdown", () => {
  const page = splitMarkdown(words);

  it("opens with the page's heading and intro, as the screen does", () => {
    expect(page.startsWith(`# ${words("door.split.heading")}\n\n${words("door.split.intro")}\n\n`)).toBe(true);
  });

  it("lists the example house's people and every chore with how often and its effort", () => {
    expect(page).toContain("- Alex\n- Sam\n- Jo");
    expect(page).toContain("| Name | How often | Effort |\n| --- | --- | --- |");
    for (const chore of sampleSplit().chores) expect(page).toContain(`| ${chore.name} |`);
    expect(page).toContain("| Kitchen deep clean | Every 2 weeks | 5 pts |");
  });

  it("says who does what each week with the same totals the screen shows", () => {
    for (const share of splitChores(sampleSplit(), words)) {
      expect(page).toContain(`### ${share.name}\n\n${share.total} pts over 4 weeks\n\n- Week 1: `);
    }
    expect(page.match(/^- Week \d: /gm)).toHaveLength(12);
  });

  it("ends with what a house adds, and holds no raw HTML", () => {
    expect(page.endsWith(words("door.split.startBody"))).toBe(true);
    expect(page).not.toMatch(/<[a-z]/i);
  });

  it("reads in French too", () => {
    const fr = splitMarkdown(wordsFor("fr", "housemates"));
    expect(fr.startsWith(`# ${wordsFor("fr", "housemates")("door.split.heading")}`)).toBe(true);
    expect(fr).not.toContain("Week 1");
  });
});
