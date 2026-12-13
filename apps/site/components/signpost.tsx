import { APP_NAME } from "@app/core";

import { signpostWays } from "@/lib/signpost";

import { Sign } from "./sign";

// A signpost in an article (docs/specs/articles.md): fingers pointing each
// way, each with where it goes and who should go that way, on the pavement
// as the brand's signs are. The words are the article's own, so the owner
// changes them on the admin pages (lib/signpost.ts reads them).

/** A signpost whose fingers point alternately left and right; Jonz's carries the J. Nothing when it has no ways. */
export function Signpost({ ways }: { ways?: string }) {
  const list = signpostWays(ways);
  if (!list.length) return null;
  return (
    <figure className="signpost" aria-label={list.map((w) => `${w.why}: ${w.to}.`).join(" ")}>
      <span className="spole" aria-hidden />
      <ul>
        {list.map((w, i) => (
          <li key={w.to} className={i % 2 ? "right" : "left"}>
            <span className="finger">
              <span className="fface">
                {w.to === APP_NAME ? <Sign size={26} /> : null}
                <b>{w.to}</b>
                <span>{w.why}</span>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
