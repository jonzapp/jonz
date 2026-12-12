import "server-only";

import { REPORT_LIMITS, SiteReportRequest } from "@app/core";
import { randomUUID } from "node:crypto";

import { env } from "@/lib/env";
import { BUCKETS } from "@/lib/files";
import type { AdminClient } from "@/lib/supabase/admin";

// The site's /report page (docs/specs/site.md, "Report a problem"): a form
// with no account, so the API checks Cloudflare's bot check itself, and
// puts the screenshots in report-shots under site/ with the server's key
// before receive_site_report takes the report (lib/moves/reports.ts).

const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** A JPEG's first bytes: the page sends every screenshot as one, as the app does. */
const JPEG = [0xff, 0xd8, 0xff];

/**
 * Whether Cloudflare says the token came from a person, on this address.
 * With no TURNSTILE_SECRET, production says no (a report never comes in
 * unchecked) and staging and local say yes.
 */
export async function passesBotCheck(token: string, ip: string | null): Promise<boolean> {
  const secret = env.turnstileSecret();
  if (!secret) return env.stage() !== "production";
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const answer = await fetch(VERIFY, { method: "POST", body, signal: AbortSignal.timeout(5000) });
    return ((await answer.json()) as { success?: unknown }).success === true;
  } catch {
    return false;
  }
}

/** The visitor's address, as Vercel passes it on: the first in x-forwarded-for. */
export function visitorIp(request: Request): string | null {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
}

/** What's wrong with a form that isn't a report, by its first wrong field, as errors.ts names it. */
const WRONG: Record<string, "report_kind" | "report_words" | "report_email"> = { kind: "report_kind", words: "report_words", email: "report_email" };

/** The form's fields as a report, or the code for what's wrong with them. */
export function siteReportOf(form: FormData): SiteReportRequest | { wrong: string } {
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : undefined;
  };
  const parsed = SiteReportRequest.safeParse({
    kind: field("kind"),
    words: field("words"),
    email: field("email")?.trim(),
    token: field("token") ?? "",
    page: field("page") || undefined,
  });
  if (parsed.success) return parsed.data;
  return { wrong: WRONG[String(parsed.error.issues[0]?.path[0])] ?? "report_words" };
}

/** The screenshots sent, each a JPEG no bigger than the app's; null when one isn't, or there are too many. */
export async function shotsOf(form: FormData): Promise<Uint8Array[] | null> {
  const files = form.getAll("shots").filter((f): f is File => typeof f !== "string" && f.size > 0);
  if (files.length > REPORT_LIMITS.shots) return null;
  const shots: Uint8Array[] = [];
  for (const file of files) {
    if (file.size > REPORT_LIMITS.shotBytes) return null;
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!JPEG.every((b, i) => bytes[i] === b)) return null;
    shots.push(bytes);
  }
  return shots;
}

/** Puts the screenshots in the bucket under site/; their paths, or null (and none left behind) when Storage refuses one. */
export async function keepShots(db: AdminClient, shots: readonly Uint8Array[]): Promise<string[] | null> {
  const paths: string[] = [];
  for (const bytes of shots) {
    const path = `site/${randomUUID()}.jpg`;
    const { error } = await db.storage.from(BUCKETS.shot).upload(path, bytes, { contentType: "image/jpeg" });
    if (error) {
      await dropShots(db, paths);
      return null;
    }
    paths.push(path);
  }
  return paths;
}

/** Takes screenshots away again, when the report they were for didn't go in. */
export async function dropShots(db: AdminClient, paths: readonly string[]): Promise<void> {
  if (paths.length) await db.storage.from(BUCKETS.shot).remove([...paths]);
}
