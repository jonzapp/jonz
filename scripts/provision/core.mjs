// Lets a plain Node script use @app/core's TypeScript (Node 22 strips the
// types). Core imports its files without an extension, and its folders by
// their index, as its bundlers allow; Node asks for the file, so this tries
// ".ts", then "/index.ts", when a relative import has no extension. Core's
// words are JSON imported without `with { type: "json" }`, which Node also
// asks for, so .json files are read as JSON.
import { register } from "node:module";

let registered = false;

/** Imports packages/core/src/<file>, e.g. loadCore("auth-email.ts"). */
export async function loadCore(file) {
  if (!registered) {
    register(
      "data:text/javascript," +
        encodeURIComponent(`export async function resolve(spec, ctx, next) {
          if (spec.startsWith(".") && !/\\.[a-z]+$/.test(spec)) {
            for (const tail of [".ts", "/index.ts"]) {
              try { return await next(spec + tail, ctx); } catch {}
            }
          }
          if (spec.endsWith(".json")) return { ...(await next(spec, ctx)), importAttributes: { type: "json" } };
          return next(spec, ctx);
        }`),
    );
    registered = true;
  }
  return import(new URL(`../../packages/core/src/${file}`, import.meta.url).href);
}
