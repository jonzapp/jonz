import "server-only";

import { BIN_NIGHT, withAlpha, type MonthPicture } from "@app/core";
import { ImageResponse } from "next/og";

import { cardFonts, SHIELD_IMAGE } from "@/lib/share/card";

/**
 * The month's picture (docs/specs/month-picture.md), drawn by `next/og`
 * (Satori) as the link cards are (lib/share/card.tsx): Day's pavement, the
 * JONZ sign at the top as the monthly report's email starts, the heading in
 * Overpass Black caps, then Who did what as the email draws it. 1080 wide,
 * at least 1350 tall (4:5, what a group chat shows whole), and taller for
 * a bigger house. Satori lays out with flexbox only, so every element with
 * more than one child says `display: flex`, and every line of words its
 * own line height, which the picture's height is worked out from.
 */

const L = BIN_NIGHT.light;

/** A bar's colour, as the monthly report names it (good, hivis, hazard...). */
type EmailBarTone = MonthPicture["lines"][number]["bars"][number];
const WIDTH = 1080;
const MIN_HEIGHT = 1350;
const PAD = 72;
const INNER = WIDTH - PAD * 2;
const LINE = 1.2;

/** Sizes, in pixels: one place, so the height adds up the same parts the drawing draws. */
const S = {
  brand: 90,
  rule: { above: 34, height: 6 },
  heading: { above: 44, size: 74, line: 1.05 },
  lead: { above: 20, size: 38 },
  list: { above: 34 },
  row: { border: 2, top: 24, name: 38, gap: 4, meta: 28, barsAbove: 18, bar: 22, bottom: 26 },
  key: { above: 30, size: 26, gap: 16, swatch: 36, item: 210 },
};

/** Each bar's colour: the app's week strip (week-strip.tsx) on Day. */
const TONE: Record<EmailBarTone, string> = {
  good: L.good,
  hivis: L.hivis,
  hazard: L.hazard,
  ink: L.foreground,
  grey: withAlpha(L.mutedForeground, 0.4),
  faint: withAlpha(L.mutedForeground, 0.25),
  outline: "transparent",
};

/** The picture as a PNG, with its size. */
export async function drawMonthPicture(picture: MonthPicture): Promise<{ png: Buffer; width: number; height: number }> {
  const height = Math.max(MIN_HEIGHT, heightOf(picture));
  const image = new ImageResponse(<Picture picture={picture} />, { width: WIDTH, height, fonts: await cardFonts([400, 700, 900]) });
  return { png: Buffer.from(await image.arrayBuffer()), width: WIDTH, height };
}

/**
 * How many lines `text` takes at `size` in `width`, going by a generous
 * average letter width (`em`): a picture a little too tall leaves pavement
 * at the foot, where one too short would cut the key off.
 */
function linesOf(text: string, size: number, em: number): number {
  const most = Math.max(1, Math.floor(INNER / (size * em)));
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/)) {
    const length = word.length + (used > 0 ? 1 : 0);
    if (used + length > most && used > 0) {
      lines += 1;
      used = word.length;
    } else used += length;
  }
  return lines;
}

function heightOf(picture: MonthPicture): number {
  const { row, key } = S;
  const top = PAD + S.brand + S.rule.above + S.rule.height;
  const heading = S.heading.above + linesOf(picture.heading.toUpperCase(), S.heading.size, 0.7) * S.heading.size * S.heading.line;
  const lead = S.lead.above + linesOf(picture.lead, S.lead.size, 0.56) * S.lead.size * LINE;
  const rows = picture.lines.reduce(
    (sum, l) => sum + row.border + row.top + row.name * LINE + row.gap + linesOf(l.meta, row.meta, 0.52) * row.meta * LINE + row.barsAbove + row.bar + row.bottom,
    0,
  );
  const keyRows = Math.ceil(picture.key.items.length / Math.max(1, Math.floor(INNER / key.item)));
  const keyHeight = key.above + linesOf(picture.key.about, key.size, 0.52) * key.size * LINE + keyRows * (key.gap + key.size * LINE);
  return Math.ceil(top + heading + lead + S.list.above + rows + keyHeight + PAD);
}

function Picture({ picture }: { picture: MonthPicture }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: PAD, backgroundColor: L.background, fontFamily: "Overpass", color: L.foreground }}>
      <Brand />
      <div style={{ display: "flex", height: S.rule.height, marginTop: S.rule.above, backgroundColor: L.foreground }} />
      <div style={{ marginTop: S.heading.above, fontSize: S.heading.size, fontWeight: 900, lineHeight: S.heading.line, letterSpacing: 1, textTransform: "uppercase" }}>
        {picture.heading}
      </div>
      <div style={{ marginTop: S.lead.above, fontSize: S.lead.size, fontWeight: 700, lineHeight: LINE }}>{picture.lead}</div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: S.list.above }}>
        {picture.lines.map((line, i) => (
          <Line key={`${i}:${line.title}`} line={line} />
        ))}
      </div>
      <Key pictureKey={picture.key} />
    </div>
  );
}

/** The small sign at the top, as the monthly report's email starts: J and JONZ on an amber plate, the address beside it. */
function Brand() {
  return (
    <div style={{ display: "flex", height: S.brand, alignItems: "center", justifyContent: "space-between" }}>
      <div style={{ display: "flex", padding: 6, borderRadius: 14, backgroundColor: L.hivis }}>
        <div style={{ display: "flex", alignItems: "center", padding: "8px 20px 8px 12px", border: `5px solid ${L.foreground}`, borderRadius: 10 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={SHIELD_IMAGE} width={52} height={52} alt="" />
          <div style={{ marginLeft: 12, paddingTop: 6, fontSize: 44, fontWeight: 900, lineHeight: 1, letterSpacing: 1 }}>JONZ</div>
        </div>
      </div>
      <div style={{ fontSize: 32, fontWeight: 700, color: L.mutedForeground }}>jonz.app</div>
    </div>
  );
}

function Line({ line }: { line: MonthPicture["lines"][number] }) {
  const { row } = S;
  return (
    <div style={{ display: "flex", flexDirection: "column", borderTop: `${row.border}px solid ${L.border}`, padding: `${row.top}px 0 ${row.bottom}px` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <div style={{ fontSize: row.name, fontWeight: 700, lineHeight: LINE }}>{line.title}</div>
        {line.side ? <div style={{ fontSize: row.meta, lineHeight: LINE, color: L.mutedForeground }}>{line.side}</div> : null}
      </div>
      <div style={{ marginTop: row.gap, fontSize: row.meta, lineHeight: LINE, color: L.mutedForeground }}>{line.meta}</div>
      <div style={{ display: "flex", marginTop: row.barsAbove }}>
        {line.bars.map((tone, i) => (
          <Bar key={i} tone={tone} first={i === 0} />
        ))}
      </div>
    </div>
  );
}

/** A bar's colour, and an outline for a week still going (never in a finished month, but drawn as the app would). */
const fill = (tone: EmailBarTone) => ({ backgroundColor: TONE[tone], ...(tone === "outline" ? { border: `3px solid ${L.mutedForeground}` } : {}) });

function Bar({ tone, first }: { tone: EmailBarTone; first: boolean }) {
  const { bar } = S.row;
  return <div style={{ flex: 1, height: bar, borderRadius: bar / 2, marginLeft: first ? 0 : 10, ...fill(tone) }} />;
}

function Key({ pictureKey }: { pictureKey: MonthPicture["key"] }) {
  const { key } = S;
  return (
    <div style={{ display: "flex", flexDirection: "column", marginTop: key.above }}>
      <div style={{ fontSize: key.size, lineHeight: LINE, color: L.mutedForeground }}>{pictureKey.about}</div>
      <div style={{ display: "flex", flexWrap: "wrap" }}>
        {pictureKey.items.map(({ tone, label }) => (
          <div key={label} style={{ display: "flex", alignItems: "center", marginTop: key.gap, marginRight: 30 }}>
            <div style={{ width: key.swatch, height: 20, borderRadius: 10, ...fill(tone) }} />
            <div style={{ marginLeft: 10, fontSize: key.size, lineHeight: LINE, color: L.mutedForeground }}>{label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
