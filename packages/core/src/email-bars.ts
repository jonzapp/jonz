/**
 * The monthly report's blocks (docs/specs/month-report.md): people over a
 * bar a week in the Track record's colours, the key that says what the
 * colours mean, and a card of amounts. Tables and inline styles, as every
 * email block is (email.ts).
 */

import { C, DISPLAY, FONT } from "./email-look";
import { escapeHtml } from "./share";

/** A bar's colour: the app's WeekStrip colours (week-strip.tsx), as fixed values. */
export type EmailBarTone = "good" | "hivis" | "hazard" | "ink" | "grey" | "faint" | "outline";

/** One person's line in a "bars" block: their name, how it went under it, a note on the right, then a bar each. */
export interface EmailBarRow {
  title: string;
  meta: string;
  side?: string;
  bars: readonly EmailBarTone[];
}

/** A line in a card: what it is, and its amount on the right; `owing` draws the amount in hazard. */
interface EmailCardRow {
  label: string;
  value: string;
  owing?: boolean;
}

/** What the bars mean: a sentence, then each colour in a word. */
export interface EmailKey {
  about: string;
  items: readonly { tone: EmailBarTone; label: string }[];
}

/** A card: a title, a line under it, then amounts (the monthly report's Settle up). */
export interface EmailCard {
  title: string;
  text?: string;
  rows: readonly EmailCardRow[];
}

/** Each tone's light colour; the dark ones are in email.ts's STYLE, by the same class. */
const TONE: Record<EmailBarTone, string> = {
  good: C.good,
  hivis: C.hivis,
  hazard: C.hazard,
  ink: C.ink,
  grey: C.grey,
  faint: C.faint,
  outline: "transparent",
};

/** One bar, `height` tall: a table cell carries the colour, so Outlook draws it too (square-cornered). */
function barCell(tone: EmailBarTone, height: number, width = ""): string {
  const edge = tone === "outline" ? `border:1.5px solid ${C.muted};` : "";
  return `<td class="jz-bar-${tone}"${width ? ` width="${width}"` : ""} style="height:${height}px;border-radius:5px;background:${TONE[tone]};${edge}font-size:0;line-height:0;">&nbsp;</td>`;
}

/** A bar a week that fills the row, as the Track record draws them. */
function stripHtml(bars: readonly EmailBarTone[]): string {
  const gap = `<td width="4" style="width:4px;font-size:0;line-height:0;">&nbsp;</td>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px;border-collapse:separate;table-layout:fixed;"><tr>${bars
    .map((tone, i) => (i > 0 ? gap : "") + barCell(tone, 12))
    .join("")}</tr></table>`;
}

/** People, each with their words, a note on the right (a streak) and their bars, between hairlines. */
export function barsHtml(rows: readonly EmailBarRow[]): string {
  const person = (r: EmailBarRow) => `<tr><td class="jz-rule" style="padding:14px 0 16px;border-top:1px solid ${C.line};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td valign="top"><p class="jz-ink" style="margin:0;font-family:${FONT};font-size:16px;line-height:1.35;font-weight:700;color:${C.ink};">${escapeHtml(r.title)}</p>
<p class="jz-muted" style="margin:2px 0 0;font-family:${FONT};font-size:14px;line-height:1.45;color:${C.muted};">${escapeHtml(r.meta)}</p></td>
${r.side ? `<td align="right" valign="top" class="jz-muted" style="padding-left:12px;font-family:${FONT};font-size:13px;line-height:1.6;color:${C.muted};white-space:nowrap;">${escapeHtml(r.side)}</td>` : ""}
</tr></table>${stripHtml(r.bars)}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 4px;border-collapse:collapse;">${rows.map(person).join("")}</table>`;
}

/** What the bars mean: a sentence, then each colour in a word, side by side where they fit. */
export function keyHtml(block: EmailKey): string {
  const item = ({ tone, label }: EmailKey["items"][number]) =>
    `<table role="presentation" align="left" cellpadding="0" cellspacing="0" style="margin:0 16px 8px 0;"><tr>${barCell(tone, 12, "20")}<td class="jz-muted" style="padding:0 0 0 6px;font-family:${FONT};font-size:13px;line-height:1.3;color:${C.muted};white-space:nowrap;">${escapeHtml(label)}</td></tr></table>`;
  return `<p class="jz-muted" style="margin:4px 0 10px;font-family:${FONT};font-size:13px;line-height:1.45;color:${C.muted};">${escapeHtml(block.about)}</p>
${block.items.map(item).join("")}<div style="clear:both;height:14px;line-height:14px;font-size:0;">&nbsp;</div>`;
}

/** A card: a title, a line under it, then amounts on the right between hairlines. */
export function cardHtml(block: EmailCard): string {
  const row = (r: EmailCardRow) =>
    `<tr><td class="jz-ink jz-rule" style="padding:12px 12px 12px 0;border-top:1px solid ${C.line};font-family:${FONT};font-size:15px;line-height:1.4;color:${C.ink};">${escapeHtml(r.label)}</td><td align="right" class="${r.owing ? "jz-owing" : "jz-ink"} jz-rule" style="padding:12px 0;border-top:1px solid ${C.line};font-family:${DISPLAY};font-weight:900;font-size:20px;line-height:1.2;color:${r.owing ? C.hazard : C.ink};white-space:nowrap;">${escapeHtml(r.value)}</td></tr>`;
  const text = block.text
    ? `<p class="jz-muted" style="margin:0 0 12px;font-family:${FONT};font-size:14px;line-height:1.45;color:${C.muted};">${escapeHtml(block.text)}</p>`
    : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="jz-card" style="margin:0 0 22px;background:${C.card};border:1px solid ${C.line};border-radius:10px;border-collapse:separate;"><tr><td style="padding:18px 20px ${block.rows.length > 0 ? 6 : 16}px;">
<p class="jz-ink" style="margin:0 0 4px;font-family:${FONT};font-size:17px;line-height:1.35;font-weight:700;color:${C.ink};">${escapeHtml(block.title)}</p>
${text}${block.rows.length > 0 ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${block.rows.map(row).join("")}</table>` : ""}
</td></tr></table>`;
}
