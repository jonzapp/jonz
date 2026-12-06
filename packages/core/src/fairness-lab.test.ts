import { appendFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { BEHAVIOURS, labHouse, type LabHouse } from "./fairness-lab";
import { LAB_RULES, measureRule, ruleName, summarise, type RuleMeasure, type RuleReport } from "./fairness-measure";

// The fairness lab (docs/specs/fairness-lab.md): seeded houses whose people behave differently, run for years under
// each claim rule. CI runs a sample; `npm run lab -w @app/core` runs thousands in parallel, then writes the report.
// Weeks are counted from 1: no clock is read.

/** How the house deals: what the report splits by. */
const dealOf = (h: LabHouse) => (h.mode === "classic" ? "classic" : h.budget ? "smart with a budget" : "smart, no limit");
const TODAY = { claims: "own" } as const;
const CAPPED = { claims: "dealt", cap: 2 } as const;

describe("a sample of the lab", () => {
  const WEEKS = 156;
  const houses = Array.from({ length: 30 }, (_, i) => labHouse(i + 1, WEEKS));
  const smart = houses.filter((h) => h.mode === "smart");
  const today = smart.map((h) => measureRule(h, TODAY, WEEKS));
  const capped = smart.map((h) => measureRule(h, CAPPED, WEEKS));
  const report = summarise(capped, today);
  const before = summarise(today, today);

  test("every fairness rule holds in every house, today and with claims capped at two weeks ahead", () => {
    for (const m of [...today, ...capped]) expect(m.fails).toEqual([]);
  });

  test("with the cap, a typical Smart house stays as close to level as it does today, give or take half a big John", () => {
    expect(report.gap.mid).toBeLessThan(before.gap.mid + 0.5);
  });

  test("with the cap, everyone who isn't leaving their Johns does their share, give or take a tenth", () => {
    for (const [as, s] of Object.entries(report.doneOverShare)) {
      if (as === "slack") continue;
      expect(s.low, as).toBeGreaterThan(0.9);
      expect(s.high, as).toBeLessThan(1.1);
    }
  });

  test("without a cap, someone who claims the house's only weekly John most weeks runs far ahead, and the deal can't pay them back", () => {
    // Six people share one weekly John of 4 points (and three monthly ones). The deal gives the early bird nothing
    // most weeks, and they still end 50 and more of the house's biggest John ahead; with the cap, about one.
    const h = labHouse(133, 520);
    const end = (rule: Parameters<typeof measureRule>[1]) => measureRule(h, rule, 520).people.find((p) => p.as === "early")!.end!;
    expect(end({ claims: "dealt" })).toBeGreaterThan(50);
    expect(end(CAPPED)).toBeLessThan(2);
  });
});

// ---- The full run, for `npm run lab -w @app/core` (fairness-lab.mjs): skipped unless it sets these ----

const env = process.env;

test.skipIf(!env.LAB_OUT)("lab run: one shard of houses, every rule, measures to a file", () => {
  const [from, count, weeks] = [Number(env.LAB_FROM), Number(env.LAB_COUNT), Number(env.LAB_WEEKS)];
  for (let seed = from; seed < from + count; seed++) {
    const h = labHouse(seed, weeks);
    const lines = LAB_RULES.map((rule) => JSON.stringify({ seed, deal: dealOf(h), m: measureRule(h, rule, weeks) }));
    appendFileSync(env.LAB_OUT!, lines.join("\n") + "\n");
  }
}, 24 * 3_600_000);

/** Each deal's rows: every rule over the houses that deal that way, against the same houses today. */
function reportOf(rows: { seed: number; deal: string; m: RuleMeasure }[]): Record<string, RuleReport[]> {
  const deals = [...new Set(rows.map((r) => r.deal))].sort();
  return Object.fromEntries(deals.map((deal) => {
    const of = (rule: string) => rows.filter((r) => r.deal === deal && r.m.rule === rule).sort((a, b) => a.seed - b.seed).map((r) => r.m);
    return [deal, LAB_RULES.map((rule) => summarise(of(ruleName(rule)), of(ruleName(TODAY))))];
  }));
}

test.skipIf(!env.LAB_REPORT)("lab report: every shard's measures summed up", () => {
  const dir = env.LAB_REPORT!;
  const rows = readdirSync(dir).filter((f) => f.endsWith(".jsonl")).flatMap((f) => readFileSync(join(dir, f), "utf8").trim().split("\n").map((l) => JSON.parse(l)));
  writeFileSync(join(dir, "report.json"), JSON.stringify({ houses: new Set(rows.map((r) => r.seed)).size, behaviours: BEHAVIOURS, deals: reportOf(rows) }, null, 2));
}, 600_000);
