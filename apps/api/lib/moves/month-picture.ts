import "server-only";

import { monthPicture, monthReport, pictureReady } from "@app/core";
import type { HandlerContext } from "@app/server";

import { drawMonthPicture } from "@/lib/month-picture/draw";
import { readMonthPicture } from "@/lib/month-picture/facts";

/** The picture as the app gets it: the PNG as a data URL, its file's name, what it shows in words, and its size. */
export interface MadePicture {
  image: string;
  fileName: string;
  alt: string;
  width: number;
  height: number;
}

/**
 * The house's month as a picture for its group chat
 * (docs/specs/month-picture.md): read as the person, put into their
 * language, drawn. Free: no House Pass, and no money on it. The executor
 * has already checked they're in the house and may read its weeks. A
 * refusal word when they aren't in the house, or the month isn't over or
 * had nothing dealt in it.
 */
export async function makeMonthPicture(ctx: HandlerContext): Promise<MadePicture | "not_in_house" | "month_not_ready"> {
  const houseId = ctx.input.houseId as string;
  const month = ctx.input.month as string;
  const read = await readMonthPicture(ctx.tx, { houseId, userId: ctx.claims.sub, month });
  if (!read) return "not_in_house";
  const { record, house } = read.facts;
  const report = pictureReady({ weeks: record.weeks, now: ctx.now, zone: house.zone }, month) ? monthReport(read.facts) : null;
  if (!report) return "month_not_ready";
  const picture = monthPicture(report, read.language);
  const { png, width, height } = await drawMonthPicture(picture);
  return { image: `data:image/png;base64,${png.toString("base64")}`, fileName: picture.fileName, alt: picture.alt, width, height };
}
