import type { ReactNode } from "react";

import type { siteNav, Way } from "@/lib/front-door";

import { ForKind } from "./door-kind";
import { Nav } from "./nav";

/** Start in the bar: a house or a family, whichever side this device last picked on the front door. */
export function StartButton({ ways, small = false }: { ways: { housemates: Way; family: Way }; small?: boolean }) {
  const button = (way: Way) => (
    <a className={`btn amber${small ? " sm" : ""}`} href={way.href}>
      {way.label}
    </a>
  );
  return <ForKind housemates={button(ways.housemates)} family={button(ways.family)} />;
}

/** The ink top of a page that isn't the front door: the bar, the page's own head, and the thin tape under. */
export function PageTop({ nav, ways, children }: { nav: ReturnType<typeof siteNav>; ways: { housemates: Way; family: Way }; children: ReactNode }) {
  return (
    <header className="canvas">
      <Nav nav={nav} start={<StartButton ways={ways} small />} />
      {children}
      <div className="tape thin" />
    </header>
  );
}
