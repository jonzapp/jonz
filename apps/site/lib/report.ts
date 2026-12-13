import { REPORT_KINDS, wordsFor, type ReportKind, type SiteLanguage } from "@app/core";

// The site's Report a problem page (docs/specs/site.md): its words, picked
// on the server in the page's language and handed to the form, which runs
// in the browser. The kinds, prompts and buttons are the app's own.

/** Each kind's own words: what the box asks, its hint, and the button. */
interface KindWords {
  label: string;
  title: string;
  ask: string;
  placeholder: string;
  send: string;
}

export interface ReportWords {
  kindLabel: string;
  kinds: Record<ReportKind, KindWords>;
  email: string;
  emailHint: string;
  shots: string;
  shotsHint: string;
  shotTooBig: string;
  addShot: string;
  /** "Take out screenshot {n}", with the number put in by the form. */
  removeShot: string[];
  sending: string;
  failed: string;
  sent: string;
  /** "We read every one, and reply to {email}." before and after the address. */
  sentBody: [string, string];
  another: string;
}

/** The form's words in the page's language. */
export function reportWords(lang: SiteLanguage): ReportWords {
  const words = wordsFor(lang, "housemates");
  const kind = (k: ReportKind): KindWords => ({
    label: words(`common.report.kind.${k}`),
    title: words(`common.report.title.${k}`),
    ask: words(`common.report.words.${k}`),
    placeholder: words(`common.report.placeholder.${k}`),
    send: words(`common.report.send.${k}`),
  });
  const mark = "\u0000";
  const [before, after] = words("site.report.sentBody", { email: mark }).split(mark);
  return {
    kindLabel: words("common.report.kindLabel"),
    kinds: Object.fromEntries(REPORT_KINDS.map((k) => [k, kind(k)])) as Record<ReportKind, KindWords>,
    email: words("site.report.email"),
    emailHint: words("site.report.emailHint"),
    shots: words("common.report.screenshots"),
    shotsHint: words("site.report.shotsHint"),
    shotTooBig: words("site.report.shotTooBig"),
    addShot: words("common.report.addScreenshot"),
    removeShot: [1, 2, 3].map((n) => words("common.report.removeScreenshot", { n })),
    sending: words("site.report.sending"),
    failed: words("site.report.failed"),
    sent: words("site.report.sent"),
    sentBody: [before, after],
    another: words("site.report.another"),
  };
}

/** The longest edge a screenshot is sent at, and its JPEG quality: well under the API's 4 MB each, three to a form. */
const SHOT_EDGE = 1600;
export const SHOT_QUALITY = 0.85;

/** A picture's size, shrunk to fit SHOT_EDGE on its longest side, never grown. */
export function shotSize(width: number, height: number, edge: number = SHOT_EDGE): { width: number; height: number } {
  const scale = Math.min(1, edge / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The page someone came from, as a path, when it was on this site's address; nothing otherwise. */
export function cameFrom(referrer: string, here: string): string | undefined {
  try {
    const from = new URL(referrer);
    return from.origin === new URL(here).origin ? `${from.pathname}${from.search}`.slice(0, 300) : undefined;
  } catch {
    return undefined;
  }
}
