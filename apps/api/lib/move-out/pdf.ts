import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { APP_NAME, BIN_NIGHT, moveOutPageLine, signParts, TILE_RADIUS, type MoveOutPhoto, type MoveOutRecord, type MoveOutTable, type Words } from "@app/core";
import PDFDocument from "pdfkit";

import type { PrintPhoto } from "./photos";

/**
 * The move-out record as a PDF, drawn in Bin Night for paper: ink on white,
 * Overpass, the sign on its amber tile at the top, hazard only for the word
 * Late. The words come from core (moveOutRecord); this only lays them out.
 */

const DAY = BIN_NIGHT.light;
const INK = DAY.foreground;
const MUTED = DAY.mutedForeground;
const LINE = DAY.border;
const SUNK = DAY.muted;

const MARGIN = 48;
const GAP = 16;
/** Under the last line of a page: the footer. */
const FOOT = 24;
/** A section heading's height, its rule included (section()). */
const HEADING = 24;
/** Under each photo: its John, who did it and when, and On time or Late, a line each. */
const CAPTION = 50;
/** Photo rows on a page, two photos to a row. */
const PHOTO_ROWS = 3;
const FONTS = { body: "Overpass_400Regular.ttf", bold: "Overpass_700Bold.ttf", black: "Overpass_900Black.ttf" } as const;

/** A page size by the house's currency: Letter where paper is Letter (the US and Canada), A4 elsewhere. */
export const pageSizeFor = (currency: string) => (currency === "USD" || currency === "CAD" ? "LETTER" : "A4");

type Doc = PDFKit.PDFDocument;

/** The document and where the next thing goes. */
interface Pen {
  doc: Doc;
  y: number;
  left: number;
  width: number;
  bottom: number;
  words: Words;
}

const read = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));

/** Starts a new page when `height` more won't fit on this one. */
function room(pen: Pen, height: number) {
  if (pen.y + height <= pen.bottom) return;
  pen.doc.addPage();
  pen.y = MARGIN;
}

/** The sign: the J in its road-sign frame on an amber tile (mark.ts), `size` points square. */
function sign(doc: Doc, at: { x: number; y: number; size: number }) {
  const parts = signParts();
  const k = at.size / 512;
  doc.save().translate(at.x, at.y).scale(k);
  doc.roundedRect(0, 0, 512, 512, TILE_RADIUS).fill(DAY.hivis);
  const f = parts.frame;
  doc.roundedRect(f.x, f.y, f.size, f.size, f.radius).lineWidth(f.stroke).stroke(INK);
  const t = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/.exec(parts.j.transform)!;
  doc.translate(Number(t[1]), Number(t[2])).scale(Number(t[3]));
  doc.path(parts.j.d).lineWidth(parts.j.stroke).lineCap("butt").lineJoin("round").stroke(INK);
  doc.restore();
}

/** Words at the pen, `width` wide, moving it down by their height plus `after`. */
function say(pen: Pen, text: string, style: { font: keyof typeof FONTS; size: number; color?: string; after?: number }) {
  const { doc } = pen;
  doc.font(style.font).fontSize(style.size).fillColor(style.color ?? INK);
  const height = doc.heightOfString(text, { width: pen.width });
  room(pen, height);
  doc.text(text, pen.left, pen.y, { width: pen.width });
  pen.y += height + (style.after ?? 0);
}

function header(pen: Pen, record: MoveOutRecord) {
  const { doc, words } = pen;
  // The lockup (the app's Wordmark): the sign a quarter again as tall as the name, beside it.
  const name = 16;
  sign(doc, { x: pen.left, y: pen.y, size: name * 1.25 });
  doc.font("black").fontSize(name).fillColor(INK).text(APP_NAME.toLocaleUpperCase(words.locale), pen.left + name * 1.57, pen.y + name * 0.18, { lineBreak: false });
  pen.y += 48;
  say(pen, record.title.toLocaleUpperCase(words.locale), { font: "black", size: 26, after: 2 });
  say(pen, record.house, { font: "bold", size: 16, after: 2 });
  say(pen, record.span, { font: "body", size: 12, after: 12 });
  for (const line of record.about) say(pen, line, { font: "body", size: 10, color: MUTED, after: 4 });
  pen.y += 8;
  say(pen, record.totals, { font: "bold", size: 12, after: 20 });
}

/** A section's heading: its name in caps over a rule, kept with at least `keep` of what follows. */
function section(pen: Pen, title: string, keep: number) {
  room(pen, HEADING + keep);
  const { doc } = pen;
  doc.font("black").fontSize(12).fillColor(INK).text(title.toLocaleUpperCase(pen.words.locale), pen.left, pen.y, { lineBreak: false });
  pen.y += 18;
  doc.moveTo(pen.left, pen.y).lineTo(pen.left + pen.width, pen.y).lineWidth(1).stroke(INK);
  pen.y += 6;
}

/** A table's columns: the first takes what the others leave. */
function columns(pen: Pen, table: MoveOutTable, each: number): { x: number; w: number }[] {
  const first = pen.width - each * (table.heads.length - 1);
  return table.heads.map((_, i) => ({ x: i === 0 ? pen.left : pen.left + first + each * (i - 1), w: i === 0 ? first : each }));
}

function row(pen: Pen, cells: readonly string[], at: { cols: { x: number; w: number }[]; head: boolean }) {
  const { cols, head } = at;
  const { doc } = pen;
  doc.font(head ? "bold" : "body").fontSize(head ? 8.5 : 10);
  const height = Math.max(...cells.map((c, i) => doc.heightOfString(c || " ", { width: cols[i].w - 6 }))) + 8;
  room(pen, height);
  cells.forEach((cell, i) => {
    doc.fillColor(head ? MUTED : INK).text(cell, cols[i].x, pen.y + 4, { width: cols[i].w - 6, align: i === 0 ? "left" : "right" });
  });
  pen.y += height;
  doc.moveTo(pen.left, pen.y).lineTo(pen.left + pen.width, pen.y).lineWidth(0.5).stroke(LINE);
}

function table(pen: Pen, t: MoveOutTable, each: number) {
  if (t.rows.length === 0) return;
  section(pen, t.title, 40);
  const cols = columns(pen, t, each);
  row(pen, t.heads.map((h) => h.toLocaleUpperCase(pen.words.locale)), { cols, head: true });
  for (const r of t.rows) row(pen, r, { cols, head: false });
  pen.y += 20;
}

/** One line of words at (x, y) in its font, size and colour, cut short with an ellipsis when it's wider than `w`. Returns the line's height. */
function line(doc: Doc, text: string, at: { x: number; y: number; w: number; font: keyof typeof FONTS; size: number; color: string }) {
  doc.font(at.font).fontSize(at.size).fillColor(at.color);
  const height = doc.currentLineHeight(true);
  doc.text(text, at.x, at.y, { width: at.w, height, ellipsis: true, lineBreak: false });
  return height;
}

/** One photo with its John, who did it and when, in a box `w` wide. */
function photoCell(pen: Pen, cell: { item: MoveOutPhoto; photo: PrintPhoto; x: number; w: number; h: number }) {
  const { doc, words } = pen;
  const { item, photo, x, w, h } = cell;
  doc.rect(x, pen.y, w, h).fill(SUNK);
  if (photo) doc.image(photo.jpeg, x, pen.y, { fit: [w, h], align: "center", valign: "center" });
  else doc.font("body").fontSize(9).fillColor(MUTED).text(words("house.moveOut.pdf.photoGone"), x + 8, pen.y + h / 2 - 6, { width: w - 16, align: "center" });
  let y = pen.y + h + 6;
  y += line(doc, item.john, { x, y, w, font: "bold", size: 10.5, color: INK });
  y += line(doc, item.line, { x, y, w, font: "body", size: 9, color: MUTED });
  line(doc, item.mark, { x, y, w, font: "bold", size: 9, color: item.late ? DAY.hazard : INK });
}

/** Every photo, two to a row and PHOTO_ROWS rows to a page, each row kept whole on its page. */
function photoGrid(pen: Pen, record: MoveOutRecord, photos: readonly PrintPhoto[]) {
  const { items, note, title } = record.photos;
  const w = (pen.width - GAP) / 2;
  // As tall as a 4:3 photo, or less, so PHOTO_ROWS rows fit under the heading on a page.
  const page = pen.bottom - MARGIN - HEADING - GAP * (PHOTO_ROWS - 1);
  const h = Math.floor(Math.min(w * 0.75, page / PHOTO_ROWS - CAPTION));
  const cellHeight = h + CAPTION;
  section(pen, title, items.length ? cellHeight : 20);
  for (let i = 0; i < items.length; i += 2) {
    room(pen, cellHeight);
    photoCell(pen, { item: items[i], photo: photos[i], x: pen.left, w, h });
    if (items[i + 1]) photoCell(pen, { item: items[i + 1], photo: photos[i + 1], x: pen.left + w + GAP, w, h });
    pen.y += cellHeight + GAP;
  }
  if (note) say(pen, note, { font: "body", size: 10, color: MUTED });
}

/** "Flat 3, move-out record, page 2 of 9" at the foot of every page. */
function footers(pen: Pen, house: string) {
  const { doc } = pen;
  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i++) {
    doc.switchToPage(i);
    const line = moveOutPageLine(house, { n: i - start + 1, of: count }, pen.words);
    // Below the bottom margin, so it never starts a page of its own.
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font("body").fontSize(8).fillColor(MUTED).text(line, pen.left, doc.page.height - MARGIN + 8, { width: pen.width, align: "center", lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
}

/** The whole record as a PDF's bytes. `photos` are record.photos.items' pictures, in order. */
export async function drawMoveOut(record: MoveOutRecord, photos: readonly PrintPhoto[], page: { size: string; words: Words }): Promise<Buffer> {
  const [body, bold, black] = await Promise.all([read(FONTS.body), read(FONTS.bold), read(FONTS.black)]);
  const doc = new PDFDocument({
    size: page.size,
    margin: MARGIN,
    bufferPages: true,
    // Overpass from the start, so pdfkit never loads its own Helvetica off the disk. It takes a font's bytes; its types say only a name.
    font: body as unknown as string,
    lang: page.words.language,
    displayTitle: true,
    info: { Title: `${record.title}, ${record.house}`, Author: APP_NAME, Creator: APP_NAME },
  });
  doc.registerFont("body", body).registerFont("bold", bold).registerFont("black", black);
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const ended = new Promise<void>((resolve, reject) => {
    doc.on("end", resolve);
    doc.on("error", reject);
  });
  const width = doc.page.width - MARGIN * 2;
  const pen: Pen = { doc, y: MARGIN, left: MARGIN, width, bottom: doc.page.height - MARGIN - FOOT, words: page.words };
  header(pen, record);
  table(pen, record.people, 62);
  table(pen, record.weeks, 90);
  photoGrid(pen, record, photos);
  footers(pen, record.house);
  doc.end();
  await ended;
  return Buffer.concat(chunks);
}
