import "server-only";

/**
 * Jonz's Instagram account, through the Instagram API with Instagram Login
 * (graph.instagram.com): publishing a carousel the way Instagram's
 * content publishing guide sets out, and renewing the account's token.
 * Instagram fetches each picture from its public address, so nothing is
 * uploaded from here. `io` is the network and the wait between checks, so
 * a test can stand in for both.
 */

const HOST = "https://graph.instagram.com";
const VERSION = "v25.0";
/** How often to ask whether Instagram has the pictures ready, and how many times before giving up (inside /v1's 60 seconds). */
const CHECK_EVERY_MS = 2000;
const CHECKS = 15;

export interface GraphIo {
  fetch: typeof fetch;
  wait: (ms: number) => Promise<void>;
}

export const LIVE_IO: GraphIo = { fetch: (input, init) => fetch(input, init), wait: (ms) => new Promise((r) => setTimeout(r, ms)) };

/** Instagram's refusal, in its own words, with its code (190 is a token that no longer works). */
export class InstagramError extends Error {
  constructor(
    message: string,
    readonly code: number | null,
  ) {
    super(message);
  }
}

type Answer = Record<string, unknown> & { error?: { message?: string; code?: number } };

/** Calls to the account with `token`: a GET, or a POST of form fields. */
export function graph(token: string, io: GraphIo = LIVE_IO) {
  return async function call(path: string, fields: Record<string, string> = {}, post = false): Promise<Answer> {
    const params = new URLSearchParams({ ...fields, access_token: token });
    const url = `${HOST}/${path.startsWith("refresh_access_token") ? "" : `${VERSION}/`}${path}`;
    const response = post ? await io.fetch(url, { method: "POST", body: params }) : await io.fetch(`${url}?${params}`);
    const answer = (await response.json().catch(() => ({}))) as Answer;
    if (!response.ok || answer.error) throw new InstagramError(answer.error?.message ?? `Instagram answered ${response.status}`, answer.error?.code ?? null);
    return answer;
  };
}

export type GraphCall = ReturnType<typeof graph>;

/** The account a token works for: calls with it, and its Instagram user id. */
export interface Account {
  call: GraphCall;
  user: string;
}

const idOf = (answer: Answer, what: string): string => {
  if (typeof answer.id === "string" || typeof answer.id === "number") return String(answer.id);
  throw new InstagramError(`Instagram didn't give ${what} an id`, null);
};

/** The account's Instagram user id: also the check that a token works. */
export async function accountId(call: GraphCall): Promise<string> {
  const me = await call("me", { fields: "user_id" });
  if (typeof me.user_id !== "string" && typeof me.user_id !== "number") throw new InstagramError("Instagram didn't say whose account this is", null);
  return String(me.user_id);
}

/** Waits until Instagram has a container's media ready to publish. */
async function ready(call: GraphCall, container: string, io: GraphIo): Promise<void> {
  for (let check = 0; check < CHECKS; check++) {
    const { status_code: status } = await call(container, { fields: "status_code" });
    if (status === "FINISHED") return;
    if (status === "ERROR" || status === "EXPIRED") throw new InstagramError(`Instagram couldn't use a picture (${String(status).toLowerCase()})`, null);
    await io.wait(CHECK_EVERY_MS);
  }
  throw new InstagramError("Instagram took too long to get the pictures ready. Try posting it again.", null);
}

/**
 * Posts `pictures` (public JPEG addresses, 2 to 10) as one carousel with
 * `caption`: a container for each picture, one for the carousel, then
 * publishing it. Answers the post's id and its link.
 */
export async function publishCarousel({ call, user }: Account, post: { pictures: string[]; caption: string }, io: GraphIo = LIVE_IO): Promise<{ mediaId: string; permalink: string | null }> {
  const items = await Promise.all(post.pictures.map(async (url) => idOf(await call(`${user}/media`, { image_url: url, is_carousel_item: "true" }, true), "a picture")));
  await Promise.all(items.map((item) => ready(call, item, io)));
  const carousel = idOf(await call(`${user}/media`, { media_type: "CAROUSEL", children: items.join(","), caption: post.caption }, true), "the post");
  await ready(call, carousel, io);
  const mediaId = idOf(await call(`${user}/media_publish`, { creation_id: carousel }, true), "the published post");
  const { permalink } = await call(mediaId, { fields: "permalink" }).catch(() => ({ permalink: null }));
  return { mediaId, permalink: typeof permalink === "string" ? permalink : null };
}

/** A renewed token for the account (it must be a day old, and not run out): another 60 days. */
export async function renewToken(call: GraphCall): Promise<string> {
  const answer = await call("refresh_access_token", { grant_type: "ig_refresh_token" });
  if (typeof answer.access_token !== "string") throw new InstagramError("Instagram didn't give a renewed token", null);
  return answer.access_token;
}
