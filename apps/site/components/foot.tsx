import Link from "next/link";

import type { siteFoot } from "@/lib/front-door";

import { Sign } from "./sign";

/** The foot of every page: the lockup and its line, then every page worth finding. */
export function Foot({ foot }: { foot: ReturnType<typeof siteFoot> }) {
  return (
    <footer className="canvas">
      <div className="wrap foot">
        <div className="footcols">
          <div className="footbrand">
            <Link className="lockup" href="/">
              <Sign size={30} ink="var(--amber)" />
              <b>{foot.name}</b>
            </Link>
            <p className="muted small">{foot.line}</p>
          </div>
          {foot.columns.map((column) => (
            <div key={column.title}>
              <h2>{column.title}</h2>
              {column.links.map((link) => (
                <a key={link.href + link.label} href={link.href}>
                  {link.label}
                </a>
              ))}
            </div>
          ))}
        </div>
        <div className="footsmall muted">
          <span>{foot.name}</span>
          {foot.small.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
}
