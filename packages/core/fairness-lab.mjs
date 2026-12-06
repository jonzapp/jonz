// The fairness lab (docs/specs/fairness-lab.md): thousands of seeded houses, each run for years under every claim
// rule, then summed up into one report. The houses and measures are src/fairness-lab.ts and src/fairness-measure.ts;
// this only runs them in parallel, a shard of houses per process, through the "lab run" and "lab report" tests.
//
//   npm run lab -w @app/core                          5,000 houses, 10 years each
//   npm run lab -w @app/core -- --houses 200 --years 3 --out /tmp/lab
//
// Slow (about twenty minutes on four cores for the default), so it's run by hand, not in CI.

import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const VITEST = join(HERE, "..", "..", "node_modules", "vitest", "vitest.mjs");

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : fallback;
};
const houses = Number(arg("houses", 5000));
const weeks = Math.round(Number(arg("years", 10)) * 52);
const out = arg("out", mkdtempSync(join(tmpdir(), "fairness-lab-")));
const shards = Math.min(houses, availableParallelism());
mkdirSync(out, { recursive: true });

/** One vitest run of the lab test file, with the lab's settings, resolving when it ends. */
function runTest(name, env) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [VITEST, "run", "src/fairness-lab.test.ts", "-t", name, "--reporter", "dot"], { cwd: HERE, env: { ...process.env, ...env }, stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? done() : fail(new Error(`${name} stopped with ${code}`))));
  });
}

const started = Date.now();
const each = Math.ceil(houses / shards);
console.log(`${houses} houses, ${weeks / 52} years each, in ${shards} shards, to ${out}`);
await Promise.all(
  Array.from({ length: shards }, (_, i) => {
    const from = 1 + i * each;
    const count = Math.min(each, houses - i * each);
    return runTest("lab run", { LAB_OUT: join(out, `shard-${i}.jsonl`), LAB_FROM: String(from), LAB_COUNT: String(count), LAB_WEEKS: String(weeks) });
  }),
);
await runTest("lab report", { LAB_REPORT: out });
const report = JSON.parse(readFileSync(join(out, "report.json"), "utf8"));
console.log(`Done in ${((Date.now() - started) / 60000).toFixed(1)} min: ${report.houses} houses, report at ${join(out, "report.json")}`);
