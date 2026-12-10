// Vercel builds the web app with this (vercel.json's buildCommand); locally
// `npm run export:web` is the same build.
//
// Production calls /api/* on its own origin, which vercel.json passes on to
// api.jonz.app. A preview must not: it runs on staging's database, so it
// calls staging's API, https://api.staging.jonz.app (EXPO_PUBLIC_API_URL in
// Vercel's Preview environment), cross-origin: apps/api lets staging's
// origins in through ALLOWED_ORIGINS. Every preview uses that name, never a
// PR's own preview of apps/api, so one API serves them all. To try a PR's
// API, put the PR on staging (the Staging workflow).
//
// Web Analytics (docs/specs/house-sources.md): with Analytics on, Vercel
// hands a build the addresses of the project's own visit counter, a path
// unique to it that ad blockers don't know, as VERCEL_OBSERVABILITY_*
// variables, under a framework's prefix (NEXT_PUBLIC_, VITE_, ...). Expo
// builds in only EXPO_PUBLIC_ ones, so they're passed on under that name.
// Without them the counter uses Vercel's shared /_vercel/insights. The log
// names what Vercel gave, never the values.
import { spawnSync } from "node:child_process";

const COUNTER = ["CLIENT_CONFIG", "BASEPATH"];

/** Vercel's counter addresses, as the EXPO_PUBLIC_ variables the app reads. */
export function analyticsEnv(env) {
  const passed = {};
  const from = [];
  for (const part of COUNTER) {
    const name = `VERCEL_OBSERVABILITY_${part}`;
    const key = Object.keys(env)
      .filter((k) => (k === name || k.endsWith(`_${name}`)) && env[k])
      .sort((a, b) => Number(b.startsWith("EXPO_PUBLIC_")) - Number(a.startsWith("EXPO_PUBLIC_")) || a.localeCompare(b))[0];
    if (!key) continue;
    passed[`EXPO_PUBLIC_${name}`] = env[key];
    from.push(key);
  }
  return { passed, from };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const env = process.env;
  if (env.VERCEL_ENV === "preview") {
    if (env.EXPO_PUBLIC_API_URL) console.log(`Preview: the app calls ${env.EXPO_PUBLIC_API_URL}`);
    else console.warn("Preview with no EXPO_PUBLIC_API_URL: staging isn't set up in Vercel's Preview environment yet (DEPLOYMENT.md).");
  }
  const counter = analyticsEnv(env);
  console.log(
    counter.from.length > 0
      ? `Web Analytics: the counter's own addresses, from ${counter.from.join(" and ")}`
      : "Web Analytics: Vercel gave no counter addresses, so the app uses /_vercel/insights",
  );
  const run = spawnSync("npm", ["run", "export:web"], { stdio: "inherit", env: { ...env, ...counter.passed } });
  process.exit(run.status ?? 1);
}
