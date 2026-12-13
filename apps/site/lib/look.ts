import { BIN_NIGHT, withAlpha } from "@app/core";

// The site's one look (docs/style/site.md): Bin Night by day, with an ink
// canvas at the top and foot so it reads as the site, not the app. It never
// follows the phone's dark mode. Every colour comes from Bin Night itself.

const DAY = BIN_NIGHT.light;
const NIGHT = BIN_NIGHT.dark;

/** The site's colours as CSS variables, set once on the page (layout.tsx) and read by site.css. */
export const SITE_COLOURS: Record<string, string> = {
  // The body: paper cards on pavement, tarmac ink.
  "--paper": DAY.card,
  "--band": DAY.background,
  "--text": DAY.foreground,
  "--muted": DAY.mutedForeground,
  "--line": DAY.border,
  "--amber": DAY.hivis,
  "--on-amber": DAY.onHivis,
  // The ink canvas: tarmac with paper words, and night's quieter greys on it.
  "--canvas": DAY.foreground,
  "--canvas-text": DAY.card,
  "--canvas-muted": NIGHT.mutedForeground,
  "--canvas-line": NIGHT.border,
  "--glow": withAlpha(DAY.hivis, 0.3),
  // What a search found, marked in amber in the list.
  "--mark": withAlpha(DAY.hivis, 0.45),
  "--chip": withAlpha(DAY.card, 0.08),
  "--chip-line": withAlpha(DAY.card, 0.18),
  // A status notice, as the app draws it by day and night alike: night's card, ink and hazard, under hazard tape.
  "--hazard": DAY.hazard,
  "--status": NIGHT.card,
  "--status-text": NIGHT.foreground,
  "--status-icon": NIGHT.hazard,
  "--status-link": NIGHT.primary,
  // Each kind of John's bin lid, as the app colours it: the articles' diagrams draw Johns in them.
  ...Object.fromEntries(Object.entries(DAY.bin).map(([lid, colour]) => [`--bin-${lid}`, colour])),
};
