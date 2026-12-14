import { fairShareShown } from "@app/core";
import type { ReactNode } from "react";

// The panel every article diagram sits in (docs/style/site.md, "Diagrams
// worked out by the deal"): its title, the drawing, and a line saying what
// to see. The label says the same in words for a screen reader.

/** "1 point", "3 points". */
export const pts = (n: number) => (n === 1 ? "1 point" : `${n} points`);

/** The fair share to a tenth of a point (core's fairShareShown, as the Instagram pictures show it). */
export const share = fairShareShown;

export function Panel({ title, label, caption, children }: { title: string; label: string; caption: string; children: ReactNode }) {
  return (
    <figure className="fig" aria-label={label}>
      <div className="ft">{title}</div>
      {children}
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
