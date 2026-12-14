import "server-only";

import { INDEXNOW_ENDPOINT, indexNowRequest } from "@app/core";
import { after } from "next/server";

import { env } from "@/lib/env";

// Telling search engines which of jonz.app's pages changed (IndexNow, see
// packages/core/src/indexnow.ts). A courtesy: nothing waits on it, and a
// refusal or no answer only goes in the logs.

/** How long IndexNow gets to answer before it's let go. */
const ANSWER_WITHIN_MS = 5_000;

/**
 * Tells IndexNow these pages changed, once the answer has gone back (Next's
 * after, so the save has been kept), and from production only: a save on
 * staging or a laptop changes nothing on jonz.app.
 */
export function announce(pages: readonly string[]): void {
  if (pages.length === 0 || env.stage() !== "production") return;
  try {
    after(() => sendToIndexNow(pages));
  } catch (error) {
    // Outside a request (a script): nobody to tell, and nothing lost.
    console.error("IndexNow left out", error);
  }
}

/** Sends the pages to IndexNow: true if it took them (200, or 202 while it checks the key). */
export async function sendToIndexNow(pages: readonly string[], send: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await send(INDEXNOW_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(indexNowRequest(pages)),
      signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
    });
    if (response.ok) return true;
    console.error(`IndexNow answered ${response.status} for ${pages.join(" ")}`);
  } catch (error) {
    console.error("IndexNow didn't answer", error);
  }
  return false;
}
