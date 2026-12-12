// The notices' band at the top of every page (docs/specs/site.md,
// "Notices"). The page is written ahead of the visit, so it carries every
// notice that could show, and this browser shows the first it hasn't
// closed, before the page is first drawn: chooseNotice runs as a script
// straight after the bands, and again when one is closed.

/** Where this browser keeps the notices it closed: notice id -> when, as the app's account settings keep closedNotices. */
export const CLOSED_NOTICES_KEY = "jonz.site.closedNotices";

/**
 * Shows the first band this browser hasn't closed and that hasn't ended,
 * and hides the rest. A status comes back a day after it was closed, if
 * it's still on (core STATUS_RETURNS_AFTER_MS). It runs in the page as it
 * is written here, so it uses nothing from outside itself.
 */
function chooseNotice(key: string, statusBack: number): void {
  let closed: Record<string, string> = {};
  try {
    closed = JSON.parse(localStorage.getItem(key) || "{}") || {};
  } catch {
    closed = {};
  }
  const now = Date.now();
  let shown = false;
  document.querySelectorAll<HTMLElement>("[data-notice]").forEach((band) => {
    const at = closed[band.dataset.notice || ""];
    const ended = Boolean(band.dataset.ends) && Date.parse(band.dataset.ends || "") <= now;
    const open = !ended && (!at || (band.dataset.kind === "status" && now - Date.parse(at) >= statusBack));
    band.hidden = shown || !open;
    if (open) shown = true;
  });
}

/** The script that runs chooseNotice after the bands, and leaves it for the close button. */
export function noticeScript(statusBack: number): string {
  return `window.jonzNotices=function(){(${chooseNotice.toString()})(${JSON.stringify(CLOSED_NOTICES_KEY)},${statusBack})};window.jonzNotices();`;
}
