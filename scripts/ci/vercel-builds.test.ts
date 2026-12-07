import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// Which pushes Vercel builds. Every build costs CPU minutes (7 Dec 2026: about
// $34 a month, most of it PR previews nobody opened), so both projects build
// only production and staging, and the web build a PR only when asked
// (the label `preview`, .github/workflows/preview.yml). JSON takes no
// comments, so the why lives here; DEPLOYMENT.md, "Staging", says how to use it.

type Rules = Record<string, boolean>;

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const rulesOf = (path: string): Rules => JSON.parse(read(path)).git.deploymentEnabled;

const web = rulesOf("apps/client/vercel.json");
const api = rulesOf("apps/api/vercel.json");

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

describe("what Vercel builds", () => {
  it("builds production and staging, on both projects", () => {
    for (const branch of ["main", "staging"]) {
      expect(builds(web, branch)).toBe(true);
      expect(builds(api, branch)).toBe(true);
    }
  });

  it("builds nothing for a PR's own branch, or any other", () => {
    for (const branch of ["claude/project-thread-xehtxw", "glyn/try-this", "dependabot/npm_and_yarn/next-16.4.0", "hotfix"]) {
      expect(builds(web, branch)).toBe(false);
      expect(builds(api, branch)).toBe(false);
    }
  });

  it("builds the web app of a PR given the label, and never the API's, since every preview calls staging's", () => {
    const workflow = read(".github/workflows/preview.yml");
    expect(workflow).toContain('branch="preview/pr-$PR"');
    expect(builds(web, "preview/pr-12")).toBe(true);
    expect(builds(api, "preview/pr-12")).toBe(false);
  });

  it("reads the patterns as Vercel does", () => {
    expect(glob("**").test("claude/project-thread-xehtxw")).toBe(true);
    expect(glob("preview/**").test("preview/pr-12")).toBe(true);
    expect(glob("preview/**").test("previewer")).toBe(false);
    expect(glob("main").test("main-2")).toBe(false);
  });
});
