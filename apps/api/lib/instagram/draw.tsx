import "server-only";

import { articlePicture, type ChartSize, type InstagramPhone, type InstagramSlide } from "@app/core";
import { ImageResponse } from "next/og";
import sharp from "sharp";

import { cardFonts } from "@/lib/share/card";

import { Diagram } from "./diagrams";
import { AMBER, col, Foot, Frame, H, Heading, INK, INNER, Kicker, Lead, linesOf, MUTED, Plate, row, shieldImage, signImage, W } from "./look";

/**
 * One picture of Jonz's Instagram post (docs/specs/instagram.md), drawn as
 * a 1080 x 1350 JPEG from what the post says it shows and the article it's
 * made from. The cover is the article's road sign, the whole picture an
 * amber plate (option C of the 14 December 2026 picker); the rest are
 * pavement, as the site's articles are.
 */

/** The article a post is made from, as the picture needs it. */
export interface InstagramArticle {
  slug: string;
  title: string;
}

/** What a picture is drawn from: the post's pictures, which one (from 1), its article, and its phone picture as a PNG when it shows one. */
export interface InstagramPicture {
  slides: InstagramSlide[];
  n: number;
  article: InstagramArticle;
  phone: Buffer | null;
}

/** The cover's title size: as big as fits the plate in four lines. */
function titleSize(title: string): number {
  return [112, 100, 88, 76].find((size) => linesOf(title.toUpperCase(), { size, width: INNER - 40, em: 0.62 }) <= 4) ?? 64;
}

/** The cover: the whole picture is the article's road sign, its picture and the J at the top, its title at the foot. */
function Cover({ article, line }: { article: InstagramArticle; line: string | null }) {
  const sign = articlePicture(article.slug);
  return (
    <div style={{ display: "flex", width: W, height: H, padding: 34, backgroundColor: AMBER, fontFamily: "Overpass" }}>
      <div style={{ ...col, flex: 1, border: `20px solid ${INK}`, borderRadius: 64, padding: "64px 64px 60px", justifyContent: "space-between", color: INK }}>
        <div style={{ ...row, justifyContent: "space-between", alignItems: "flex-start" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {sign ? <img src={signImage(sign.picture, sign.count)} width={400} height={400} alt="" style={{ marginLeft: -20, marginTop: -12 }} /> : <div style={{ width: 400, height: 400 }} />}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shieldImage()} width={132} height={132} alt="" />
        </div>
        <div style={{ ...col }}>
          <div style={{ fontSize: titleSize(article.title), fontWeight: 900, lineHeight: 0.98, letterSpacing: 0.5, textTransform: "uppercase" }}>{article.title}</div>
          {line ? <div style={{ marginTop: 30, fontSize: 44, fontWeight: 700 }}>{line}</div> : null}
        </div>
      </div>
    </div>
  );
}

/** The steps' size: as big as fits between the heading and the foot. */
function stepSize(steps: string[]): number {
  const room = 760;
  const fits = (size: number) => steps.reduce((sum, s) => sum + Math.max(104, linesOf(s, { size, width: INNER - 144, em: 0.52 }) * size * 1.2) + 52, 0) <= room;
  return [52, 46, 40, 36].find(fits) ?? 34;
}

/** A short numbered answer: each number on a small amber plate. */
function Steps({ slide }: { slide: Extract<InstagramSlide, { kind: "steps" }> }) {
  const size = stepSize(slide.steps);
  return (
    <div style={{ ...col, flex: 1 }}>
      <Kicker>{slide.kicker}</Kicker>
      <Heading>{slide.heading}</Heading>
      <div style={{ ...col, marginTop: 64 }}>
        {slide.steps.map((step, i) => (
          <div key={step} style={{ ...row, alignItems: "flex-start", marginBottom: 52 }}>
            <Plate size={104}>
              <div style={{ fontSize: 58, fontWeight: 900, color: INK, paddingTop: 8 }}>{String(i + 1)}</div>
            </Plate>
            <div style={{ marginLeft: 40, fontSize: size, fontWeight: 700, lineHeight: 1.2, color: INK, width: INNER - 144, paddingTop: 14 }}>{step}</div>
          </div>
        ))}
      </div>
      {slide.foot ? <Foot>{slide.foot}</Foot> : null}
    </div>
  );
}

/** The last picture: what Jonz does, over a picture of the app on an ink panel, and where to find it. */
function Jonz({ slide, phone }: { slide: Extract<InstagramSlide, { kind: "jonz" }>; phone: Buffer | null }) {
  return (
    <div style={{ ...col, flex: 1 }}>
      <Kicker>{slide.kicker}</Kicker>
      <Heading>{slide.heading}</Heading>
      <Lead>{slide.lead}</Lead>
      <div style={{ ...row, flex: 1, marginTop: 40, borderRadius: 40, backgroundColor: INK, justifyContent: "center", alignItems: "flex-start", overflow: "hidden" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {phone ? <img src={`data:image/png;base64,${phone.toString("base64")}`} width={400} height={813} alt="" style={{ marginTop: 48 }} /> : null}
      </div>
      <div style={{ ...row, flexShrink: 0, marginTop: 34 }}>
        <div style={{ fontSize: 48, fontWeight: 900, color: INK }}>jonz.app</div>
        <div style={{ marginLeft: 20, fontSize: 36, color: MUTED, paddingTop: 2 }}>Link in bio</div>
      </div>
    </div>
  );
}

/** Any picture after the cover, in its frame. */
function Picture({ picture }: { picture: InstagramPicture }) {
  const slide = picture.slides[picture.n - 1]!;
  if (slide.kind === "cover") return <Cover article={picture.article} line={slide.line ?? null} />;
  return (
    <Frame n={picture.n} of={picture.slides.length}>
      {slide.kind === "steps" ? <Steps slide={slide} /> : null}
      {slide.kind === "jonz" ? <Jonz slide={slide} phone={picture.phone} /> : null}
      {slide.kind === "diagram" ? (
        <div style={{ ...col, flex: 1 }}>
          <Kicker>{slide.kicker}</Kicker>
          <Heading>{slide.heading}</Heading>
          {slide.lead ? <Lead>{slide.lead}</Lead> : null}
          <Diagram diagram={slide.diagram} size={(slide.size ?? 4) as ChartSize} />
        </div>
      ) : null}
    </Frame>
  );
}

/** The phone picture a slide shows, if any: the site's own, which the picture asks for by name. */
export function phoneOf(slide: InstagramSlide | undefined): InstagramPhone | null {
  return slide?.kind === "jonz" ? slide.phone : null;
}

/** A phone picture as Satori can draw it: the site keeps them as WebP, which it can't. */
export const phonePng = (webp: Buffer | ArrayBuffer) => sharp(Buffer.from(webp as ArrayBuffer)).png().toBuffer();

/** The picture as a JPEG, the one kind Instagram takes. */
export async function drawInstagramPicture(picture: InstagramPicture): Promise<Buffer> {
  const image = new ImageResponse(<Picture picture={picture} />, { width: W, height: H, fonts: await cardFonts([400, 700, 900]) });
  return sharp(Buffer.from(await image.arrayBuffer()))
    .jpeg({ quality: 90 })
    .toBuffer();
}
