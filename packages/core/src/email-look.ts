/**
 * Jonz's emails' look as fixed values (docs/specs/email.md): the colours,
 * light and dark, and the two faces, shared by every block an email draws.
 */

// Bin Night, as fixed values: an email can't read the app's theme. The dark
// ones are for mail apps that follow the phone's dark mode (Apple Mail,
// Outlook), through the one <style> block that those apps keep.
export const C = {
  paper: "#ffffff",
  ink: "#16181a",
  muted: "#596066",
  line: "#c5c9c3",
  card: "#f7f8f5",
  hivis: "#f6b800",
  night: "#1a1d20",
  nightInk: "#edefeb",
  nightMuted: "#99a0a5",
  hazard: "#c8410c",
  darkPaper: "#16181a",
  darkLine: "#33383d",
  darkMuted: "#a3aaa6",
  good: "#2e7d32",
  nightGood: "#6cc070",
  nightHivis: "#ffc21a",
  nightHazard: "#ff7a3d",
  // The app's greys are muted ink at 40% (let off, skipped, away) and 25% (nothing dealt),
  // mixed here with the paper beneath, as some mail apps can't draw a colour see-through.
  grey: "#bdbfc2",
  faint: "#d6d7d9",
  nightGrey: "#4a4e52",
  nightFaint: "#373a3d",
} as const;

export const FONT = "Arial, Helvetica, sans-serif";
/** The headline's face: Overpass where the mail app loads it (Apple Mail does), Arial Black elsewhere. */
export const DISPLAY = "Overpass, 'Arial Black', Arial, Helvetica, sans-serif";
