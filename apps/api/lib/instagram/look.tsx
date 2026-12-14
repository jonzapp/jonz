import "server-only";

import type { CSSProperties, ReactNode } from "react";

import { BIN_NIGHT, effortPictureMarkup, INSTAGRAM, pictogramSvg, SHIELD, signPictureMarkup, signSvg, type EffortPicture, type SignPicture } from "@app/core";

/**
 * The pieces every picture of an Instagram post is drawn with
 * (docs/specs/instagram.md), in the road-sign look (option C of the 14
 * December 2026 picker): a road sign for the cover, then Day's pavement, as
 * the site's articles look. Satori (next/og) lays out with flexbox only and can't read a theme,
 * so the colours come from Bin Night directly, and every element with more
 * than one child says `display: flex`. Signs and amber plates sit only on
 * pavement, never on ink (docs/brand/README.md).
 */

const L = BIN_NIGHT.light;

export const W = INSTAGRAM.width;
export const H = INSTAGRAM.height;
const PAD = 88;
export const INNER = W - PAD * 2;
export const INK = L.foreground;
export const AMBER = L.hivis;
const PAVEMENT = L.background;
export const CARD = L.card;
export const MUTED = L.mutedForeground;
export const LINE = L.border;
/** Taking turns, on the diagrams: a grey that reads against both pavement and amber. */
export const TURNS_GREY = "#9aa0a6";
export const BIN = L.bin;

export const row: CSSProperties = { display: "flex", flexDirection: "row", alignItems: "center" };
export const col: CSSProperties = { display: "flex", flexDirection: "column" };

const svgUrl = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

/** The J in its road-sign frame, in `ink`. */
export const shieldImage = (ink = INK) => svgUrl(signSvg({ ink, safe: SHIELD }));
/** An article's road-sign picture, in ink with its amber, as an image Satori can draw. */
export const signImage = (picture: SignPicture, count = 1) => svgUrl(pictogramSvg(signPictureMarkup(picture, count), { ink: INK, amber: AMBER }));
/** A job's picture in How much is a point. */
export const effortImage = (picture: EffortPicture) => svgUrl(pictogramSvg(effortPictureMarkup(picture), { ink: INK, amber: AMBER }));

/** A road sign at `size`: the amber plate with its ink border inset, as the site's cards draw it. */
export function Plate({ size, children }: { size: number; children: ReactNode }) {
  const inset = Math.max(6, Math.round(size * 0.056));
  const stroke = Math.max(5, Math.round(size * 0.042));
  const radius = Math.round(size * 0.14);
  return (
    <div style={{ display: "flex", width: size, height: size, padding: inset, borderRadius: radius, backgroundColor: AMBER, flexShrink: 0 }}>
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center", border: `${stroke}px solid ${INK}`, borderRadius: radius - inset }}>
        {children}
      </div>
    </div>
  );
}

/** The foot of every picture after the cover: the lockup, and where this picture is in the post. */
function Footer({ n, of }: { n: number; of: number }) {
  return (
    <div style={{ ...row, flexShrink: 0, justifyContent: "space-between", height: 64 }}>
      <div style={{ ...row }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={shieldImage()} width={56} height={56} alt="" />
        <div style={{ marginLeft: 14, paddingTop: 6, fontSize: 38, fontWeight: 900, letterSpacing: 1, color: INK }}>JONZ</div>
      </div>
      <div style={{ fontSize: 30, fontWeight: 700, color: MUTED, paddingTop: 6 }}>{`${n} / ${of}`}</div>
    </div>
  );
}

/** A picture after the cover: pavement, its words at the top, the footer at the foot. */
export function Frame({ n, of, children }: { n: number; of: number; children: ReactNode }) {
  return (
    <div style={{ ...col, width: W, height: H, padding: `${PAD - 8}px ${PAD}px ${PAD - 24}px`, backgroundColor: PAVEMENT, color: INK, fontFamily: "Overpass" }}>
      <div style={{ ...col, flex: 1 }}>{children}</div>
      <Footer n={n} of={of} />
    </div>
  );
}

/** The small line over a heading, as an article's section kicker. */
export function Kicker({ children }: { children: string }) {
  return <div style={{ flexShrink: 0, fontSize: 30, fontWeight: 900, letterSpacing: 3, color: MUTED, textTransform: "uppercase" }}>{children}</div>;
}

export function Heading({ children }: { children: string }) {
  return (
    <div style={{ flexShrink: 0, marginTop: 14, fontSize: 84, fontWeight: 900, lineHeight: 1.0, letterSpacing: 0.5, textTransform: "uppercase", color: INK }}>{children}</div>
  );
}

export function Lead({ children }: { children: string }) {
  return <div style={{ flexShrink: 0, marginTop: 22, fontSize: 40, fontWeight: 400, lineHeight: 1.3, color: MUTED }}>{children}</div>;
}

/** A line of words under a diagram or the steps, held at the foot of the picture. */
export function Foot({ children }: { children: string }) {
  return <div style={{ flexShrink: 0, marginTop: "auto", paddingTop: 20, marginBottom: 26, fontSize: 36, lineHeight: 1.3, color: MUTED }}>{children}</div>;
}

/** A dashed upright line: a diagram's fair share. */
export function Dashes({ height }: { height: number }) {
  return (
    <div style={{ ...col, height, width: 4 }}>
      {Array.from({ length: Math.floor(height / 22) }, (_, i) => (
        <div key={i} style={{ width: 4, height: 12, marginBottom: 10, backgroundColor: INK }} />
      ))}
    </div>
  );
}

/** A label centred over a point of a diagram, such as "Fair share, 18". */
export function Over({ x, children }: { x: number; children: string }) {
  return (
    <div style={{ ...row, height: 48, position: "relative" }}>
      <div style={{ ...row, position: "absolute", left: x - 140, width: 280, justifyContent: "center", fontSize: 30, fontWeight: 700, color: INK }}>{children}</div>
    </div>
  );
}

/**
 * How many lines `text` takes at `size` in `width`, going by a generous
 * average letter width (`em`), so a size picked by it never runs over.
 */
export function linesOf(text: string, { size, width, em }: { size: number; width: number; em: number }): number {
  const most = Math.max(1, Math.floor(width / (size * em)));
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const length = word.length + (used > 0 ? 1 : 0);
    if (used + length > most && used > 0) {
      lines += 1;
      used = word.length;
    } else used += length;
  }
  return lines;
}
