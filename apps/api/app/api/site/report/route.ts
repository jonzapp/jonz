import { humanError, type ReportDetails } from "@app/core";

import { receiveSiteReport } from "@/lib/moves/reports";
import { error, json, wordsOf } from "@/lib/respond";
import { dropShots, keepShots, passesBotCheck, shotsOf, siteReportOf, visitorIp } from "@/lib/site-report";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/site/report: the site's /report page sends a problem, an idea or
 * a question as a form (docs/specs/site.md, "Report a problem"): its kind,
 * words, an address to reply to, Cloudflare's bot check's token, the page
 * it came from and up to three JPEG screenshots. Anyone may send one once
 * the bot check passes; it lands in the owner's Inbox from "Site", and the
 * reply goes by email. The site is on the same address as the API's
 * /api/*, so no other origin is let in.
 */
export async function POST(request: Request) {
  const words = wordsOf(request);
  const form = await request.formData().catch(() => null);
  if (!form) return error(request, 400, humanError({ message: "report_words" }, words));
  const report = siteReportOf(form);
  if ("wrong" in report) return error(request, 400, humanError({ message: report.wrong }, words));
  const shots = await shotsOf(form);
  if (!shots) return error(request, 400, humanError({ message: "report_shot" }, words));
  if (!(await passesBotCheck(report.token, visitorIp(request)))) return error(request, 403, words("site.report.botCheck"));

  const db = createAdminClient();
  const paths = await keepShots(db, shots);
  if (!paths) return error(request, 500, humanError({ message: "report_shot" }, words));
  const details: ReportDetails = { pages: report.page, app: browserOf(request) };
  const made = await receiveSiteReport({ kind: report.kind, words: report.words, email: report.email, details, shots: paths });
  if ("refusal" in made) {
    await dropShots(db, paths);
    return error(request, made.refusal.code === "P0001" ? 409 : 500, humanError(made.refusal, words));
  }
  return json(request, { ok: true, id: made.id });
}

/** The browser it came from, as the owner reads it beside the report: its user agent, cut short. */
function browserOf(request: Request): string | undefined {
  const agent = request.headers.get("user-agent")?.trim();
  return agent ? `Site, ${agent}`.slice(0, 200) : "Site";
}
