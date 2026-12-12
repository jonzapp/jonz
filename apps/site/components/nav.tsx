import { APP_NAME } from "@app/core";
import { MenuIcon } from "lucide-react";
import Link from "next/link";

import type { siteNav, Way } from "@/lib/front-door";

import { Sign } from "./sign";

/** The bar along the top of every page: the lockup, the places, Sign in and Start. */
export function Nav({ nav, start }: { nav: ReturnType<typeof siteNav>; start: React.ReactNode }) {
  return (
    <div className="wrap nav">
      <Link className="lockup" href="/" aria-label={nav.home}>
        <Sign size={34} ink="var(--amber)" />
        <b>{APP_NAME}</b>
      </Link>
      <nav className="navlinks">
        {nav.places.map((place) => (
          <a key={place.href} href={place.href}>
            {place.label}
          </a>
        ))}
      </nav>
      <div className="navright">
        <a href={nav.signIn.href}>{nav.signIn.label}</a>
        <span className="navstart">{start}</span>
        <details className="menu">
          <summary aria-label={nav.menu}>
            <MenuIcon size={26} aria-hidden />
          </summary>
          <div className="menupanel">
            {[...nav.places, nav.signIn].map((place: Way) => (
              <a key={place.href} href={place.href}>
                {place.label}
              </a>
            ))}
          </div>
        </details>
      </div>
    </div>
  );
}
