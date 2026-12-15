/**
 * The road-sign pictures (Glyn's pick, 13 Dec 2026; docs/style/site.md),
 * drawn like the figures on a road sign: solid ink with thick, round-ended
 * limbs, on the amber plate. Each is SVG markup for a 100 x 100 box, so the
 * site draws it in a page (in `currentColor`, with its amber from the
 * page's `--amber`) and the API draws it into a picture (pictogramSvg, with
 * the colours written in). Which article carries which is articlePicture's.
 */
import type { EffortPicture } from "./article-diagrams";
import type { SignPicture } from "./article-signs";

/** The page's ink and amber, as the site draws a picture; pictogramSvg writes real colours over them. */
const INK = "currentColor";
const AMBER = "var(--amber)";

/** A thick, round-ended stroke: a limb, a handle, a line on a page. */
const limb = (d: string, width: number, stroke = INK) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${width}"/>`;
const solid = (d: string, fill = INK) => `<path d="${d}" fill="${fill}"/>`;
const dot = (cx: number, cy: number, r: number, fill = INK) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
const ring = (cx: number, cy: number, r: number, width: number, stroke = INK) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${stroke}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${width}"/>`;
const box = (x: number, y: number, w: number, h: number, rx: number, fill = INK) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
const frame = (x: number, y: number, w: number, h: number, rx: number, width: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${width}"/>`;

/** One housemate standing, feet on y = 96, centred on x. */
function standing(x: number, scale = 1): string {
  const body = dot(50, 15, 10) + limb("M50 31 V60", 14) + limb("M50 35 L37 56 M50 35 L63 56", 9) + limb("M50 60 L41 92 M50 60 L59 92", 10);
  return `<g transform="translate(${x} 96) scale(${scale}) translate(-50 -96)">${body}</g>`;
}

/** Housemates side by side, as many as a chart is for. */
function people(count: number): string {
  const scale = count <= 2 ? 0.95 : count === 3 ? 0.8 : count === 4 ? 0.68 : count === 5 ? 0.58 : 0.5;
  const step = 100 / count;
  return Array.from({ length: count }, (_, i) => standing(step * i + step / 2, scale)).join("");
}

/** Someone taking the wheelie bin out to the kerb. */
const BINS_OUT =
  dot(34, 14, 9) +
  limb("M32 27 L26 56", 13) +
  limb("M31 32 L52 38 M31 32 L18 48", 8) +
  limb("M26 56 L38 90 M26 56 L13 86", 9) +
  box(50, 30, 40, 8, 3) +
  solid("M53 41 H87 L83 86 H57 Z") +
  `<circle cx="60" cy="89" r="6" fill="${INK}" stroke="${AMBER}" stroke-width="3"/>`;

/** Off with a suitcase. */
const AWAY =
  dot(62, 14, 9) +
  limb("M61 27 L58 57", 13) +
  limb("M60 32 L73 49 M60 32 L42 44", 8) +
  limb("M58 57 L70 89 M58 57 L48 88", 9) +
  limb("M42 44 L32 58", 4) +
  box(12, 58, 26, 28, 4) +
  dot(17, 91, 3.5) +
  dot(33, 91, 3.5);

/** Level scales: fair. */
const SCALES =
  dot(50, 13, 6) +
  limb("M50 18 V84 M16 26 H84", 7) +
  box(30, 82, 40, 9, 4) +
  limb("M20 26 L9 54 M20 26 L31 54 M80 26 L69 54 M80 26 L91 54", 3.5) +
  solid("M6 54 H34 Q30 66 20 66 Q10 66 6 54 Z M66 54 H94 Q90 66 80 66 Q70 66 66 54 Z");

/** A clipboard of ticked boxes. */
const CHECKLIST =
  frame(20, 14, 60, 78, 7, 7) +
  box(36, 7, 28, 14, 4) +
  [34, 52, 70].map((y) => `<g>${box(30, y, 13, 13, 2)}${limb(`M33 ${y + 6.5} l3 3 l5 -6`, 2.5, AMBER)}${limb(`M50 ${y + 6.5} H70`, 5)}</g>`).join("");

/** Someone on the sofa while the jobs wait. */
const SOFA =
  limb("M82 22 l4 -6 M88 30 h6 M76 18 v-7", 4) +
  dot(24, 46, 9) +
  limb("M33 52 L62 54 L74 46 L88 50", 11) +
  solid("M8 58 H92 V78 H8 Z") +
  limb("M8 46 V82 M92 46 V82", 8) +
  limb("M16 78 V88 M84 78 V88", 6);

/** A coin going into the jar. */
const JAR =
  dot(50, 12, 9) +
  `<circle cx="50" cy="12" r="4.5" fill="none" stroke="${AMBER}" stroke-width="2.5"/>` +
  box(30, 26, 40, 10, 3) +
  limb("M43 31 H57", 3, AMBER) +
  limb("M33 38 H67 Q74 38 74 46 V82 Q74 90 66 90 H34 Q26 90 26 82 V46 Q26 38 33 38 Z", 7) +
  box(36, 74, 28, 8, 4) +
  box(38, 63, 24, 8, 4);

/** A page of rules, signed. */
const AGREEMENT =
  limb("M22 10 H58 L74 26 V90 H22 Z", 7) +
  limb("M58 10 V26 H74", 5) +
  [34, 46, 58].map((y) => limb(`M32 ${y} H64`, 5)).join("") +
  limb("M31 77 q5 -9 9 0 t9 0 t8 -2", 4) +
  limb("M62 80 L90 52", 8);

/** A table that compares, with ticks down the first column. */
const COMPARE =
  frame(10, 16, 80, 70, 7, 6) +
  limb("M10 34 H90 M37 16 V86 M63 16 V86", 5) +
  [46, 62].map((y) => `<g>${limb(`M17 ${y + 4} l5 5 l9 -11`, 5)}${limb(`M45 ${y + 4} H55 M71 ${y + 4} H81`, 5)}</g>`).join("");

/** A month on the wall, a few days marked. */
const MONTH =
  frame(12, 20, 76, 70, 7, 6) +
  limb("M12 34 H88", 12) +
  limb("M32 10 V24 M68 10 V24", 7) +
  [0, 1, 2]
    .flatMap((r) => [0, 1, 2, 3].map((c) => `<rect x="${21 + c * 15.5}" y="${46 + r * 13.5}" width="10" height="9" rx="2" fill="${INK}" opacity="${(r + c) % 3 === 0 ? 1 : 0.28}"/>`))
    .join("");

/** A spray bottle: a wipe-down. */
const SPRAY =
  solid("M30 22 H54 L60 30 H40 Z") +
  solid("M38 30 H56 V40 H38 Z") +
  solid("M36 42 H58 Q64 42 64 50 V84 Q64 90 58 90 H36 Q30 90 30 84 V50 Q30 42 36 42 Z") +
  limb("M66 22 L80 16 M66 28 H82 M66 34 L80 40", 4);

/** A vacuum, hose and all. */
const VACUUM = box(10, 52, 40, 34, 15) + dot(30, 88, 5) + limb("M44 60 Q60 30 70 18", 6) + limb("M70 18 L80 80", 6) + box(64, 80, 30, 9, 4);

/** The oven, for a deep clean. */
const OVEN =
  box(14, 14, 72, 76, 7) +
  box(24, 38, 52, 40, 4, AMBER) +
  box(30, 46, 40, 24, 2) +
  [28, 44, 60].map((x) => dot(x, 26, 4, AMBER)).join("") +
  box(68, 22, 10, 8, 2, AMBER);

/** The kitchen bin, full: its lid up, the bag showing, and the smell. */
const BIN_FULL =
  solid("M26 44 H74 L69 92 H31 Z") +
  solid("M36 44 Q50 26 64 44 Z") +
  `<rect x="20" y="30" width="44" height="8" rx="3" fill="${INK}" transform="rotate(-24 22 38)"/>` +
  limb("M70 10 Q76 16 70 22 M82 16 Q88 22 82 28", 5);

/** Someone raising a flag: it needs doing. */
const FLAG =
  dot(38, 16, 9) +
  limb("M37 29 L35 58", 13) +
  limb("M37 34 L58 22 M37 34 L24 50", 8) +
  limb("M35 58 L46 90 M35 58 L24 88", 9) +
  limb("M61 8 V62", 5) +
  solid("M63 8 H90 L82 19 L90 30 H63 Z");

/** A stopwatch: the hours there are to do it. */
const CLOCK = box(43, 6, 14, 9, 2) + ring(50, 55, 34, 9) + limb("M50 55 V33 M50 55 L64 63", 8);

const SIGNS: Record<SignPicture, (count: number) => string> = {
  scales: () => SCALES,
  checklist: () => CHECKLIST,
  "bins-out": () => BINS_OUT,
  away: () => AWAY,
  sofa: () => SOFA,
  jar: () => JAR,
  agreement: () => AGREEMENT,
  compare: () => COMPARE,
  calendar: () => MONTH,
  people,
};

const EFFORT: Record<EffortPicture, string> = { "bins-out": BINS_OUT, spray: SPRAY, vacuum: VACUUM, oven: OVEN };

/** The pictures a diagram's steps carry (the site's rule diagrams). */
export type StepPicture = "bin-full" | "flag" | "clock";
const STEPS: Record<StepPicture, string> = { "bin-full": BIN_FULL, flag: FLAG, clock: CLOCK };

/** An article's road-sign picture, as markup for a 100 x 100 box; people shows as many housemates as count. */
export const signPictureMarkup = (picture: SignPicture, count = 1): string => SIGNS[picture](count);
/** A job's picture in How much is a point. */
export const effortPictureMarkup = (picture: EffortPicture): string => EFFORT[picture];
/** A step's picture in a rule diagram. */
export const stepPictureMarkup = (picture: StepPicture): string => STEPS[picture];

/** A picture's markup as a whole SVG file in real colours, for a picture drawn on the server. */
export function pictogramSvg(markup: string, colours: { ink: string; amber: string }): string {
  const painted = markup.replaceAll(INK, colours.ink).replaceAll(AMBER, colours.amber);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${painted}</svg>`;
}
