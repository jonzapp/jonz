import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// Which pushes Vercel builds. Every build costs CPU minutes (7 Dec 2026: about
// $34 a month, most of it PR previews nobody opened), so both projects build
// only production (`main`) and staging (`staging`), as Supabase does: a PR
// is tried by putting it on staging (the Staging workflow), never on a
// preview of its own. JSON takes no comments, so the why lives here;
// DEPLOYMENT.md, "Staging", says how to use it.

type Rules = Record<string, boolean>;

const rulesOf = (path: string): Rules =>
  JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8")).git.deploymentEnabled;

const projects = { "jonz-web": rulesOf("apps/client/vercel.json"), "jonz-api": rulesOf("apps/api/vercel.json") };

// Vercel's reading of git.deploymentEnabled: a branch no rule matches
// deploys; one that matches deploys if any rule it matches is true. Patterns
// are minimatch, where `*` stops at a slash and `**` doesn't.
const escape = (text: string) => text.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
const glob = (pattern: string) => {
  const parts = pattern.split("**").map((part) => part.split("*").map(escape).join("[^/]*"));
  return new RegExp(`^${parts.join(".*")}$`);
};
const builds = (rules: Rules, branch: string) => {
  const matched = Object.entries(rules).filter(([pattern]) => glob(pattern).test(branch));
  return matched.length === 0 || matched.some(([, on]) => on);
};

describe.each(Object.entries(projects))("what Vercel builds for %s", (_name, rules) => {
  it("builds production and staging", () => {
    expect(builds(rules, "main")).toBe(true);
    expect(builds(rules, "staging")).toBe(true);
  });

  it.each(["claude/project-thread-xehtxw", "glyn/try-this", "dependabot/npm_and_yarn/next-16.4.0", "hotfix", "main-2"])(
    "builds nothing for %s, a PR's branch or any other",
    (branch) => {
      expect(builds(rules, branch)).toBe(false);
    },
  );
});

describe("reading the patterns as Vercel does", () => {
  it("lets ** cross a slash and * not", () => {
    expect(glob("**").test("claude/project-thread-xehtxw")).toBe(true);
    expect(glob("claude/*").test("claude/project-thread-xehtxw")).toBe(true);
    expect(glob("*").test("claude/project-thread-xehtxw")).toBe(false);
    expect(glob("main").test("main-2")).toBe(false);
  });
});
