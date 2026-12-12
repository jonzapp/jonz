"use client";

import { FIRST_TOUCH_KEY, firstTouch, OWN_HOSTS } from "@app/core";
import { useEffect } from "react";

/**
 * Where this visit came from (docs/specs/house-sources.md), noted once per
 * tab as the app notes it, under the same key: the front door is often the
 * first page, so the link that brought someone here is kept for when they
 * start a house in the app.
 */
export function FirstTouch() {
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(FIRST_TOUCH_KEY)) return;
      const source = firstTouch({ href: window.location.href, referrer: document.referrer, ownHosts: OWN_HOSTS });
      window.sessionStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify(source));
    } catch {
      // A tab that can't keep it starts its house as "not known", as in the app.
    }
  }, []);
  return null;
}
