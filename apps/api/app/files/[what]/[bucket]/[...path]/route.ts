import { env } from "@/lib/env";
import { BUCKETS, RECORDS_BUCKET, SEE_SECONDS } from "@/lib/files";

/**
 * Files on our own address (lib/files.ts, docs/specs/api.md C3): the site
 * passes /files/* here, so the app never talks to Supabase Storage.
 *
 * - `PUT /files/up/{bucket}/{path}?token=` puts the bytes where an
 *   upload link (proof_upload, file_upload) said.
 * - `GET /files/see/{bucket}/{path}?token=` shows a private picture while
 *   its link (file_links) works.
 * - `GET /files/photo/avatars/{path}` shows someone's photo, read with
 *   the server's key: the bucket is private like the others.
 * - `GET /files/picture/site-pictures/{path}` shows one of the site's
 *   pictures to anyone, read with the server's key. A picture's file never
 *   changes (a replacement is a new file), so it's kept for a year.
 *
 * - `GET /files/see/move-out-records/{path}?token=` shows a move-out
 *   record (lib/move-out) while its link works: the one PDF, streamed, so
 *   its size isn't held to a response's 4.5 MB.
 *
 * Storage checks its own token on each, so a link only ever does what the
 * API handed out. Pictures only, and the records' PDFs; anything Storage
 * refuses comes back as a plain 404, with nothing of Storage's in it.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Vercel takes a request body up to 4.5 MB; a picture is far smaller. */
const MOST_BYTES = 4 * 1024 * 1024;
const PICTURES = new Set(["image/jpeg", "image/png"]);
/** The site's pictures may be WebP too, as the site's own phone pictures are. */
const SITE_PICTURES = new Set([...PICTURES, "image/webp"]);
const KNOWN = new Set<string>([...Object.values(BUCKETS), RECORDS_BUCKET]);

/** What a bucket's files may be served as: the records bucket holds PDFs, every other pictures. */
const servesAs = (bucket: string, type: string) =>
  bucket === RECORDS_BUCKET ? type === "application/pdf" : (bucket === BUCKETS.picture ? SITE_PICTURES : PICTURES).has(type);

/** What's read with the server's key, and only from its own bucket: someone's photo, or a site picture. */
const SERVER_READS: Record<string, string> = { photo: BUCKETS.photo, picture: BUCKETS.picture };

/** Whether a route goes with a bucket: photos are only ever photos, and a site picture is shown or put, never a signed link. */
function fits(what: string, bucket: string): boolean {
  if (what in SERVER_READS) return SERVER_READS[what] === bucket;
  if (bucket === BUCKETS.photo) return false;
  return !(what === "see" && bucket === BUCKETS.picture);
}

/** How long each kind keeps: a photo's address changes with each new photo; a site picture's file never changes. */
const CACHE: Record<string, string> = { photo: "public, max-age=86400", picture: "public, max-age=31536000, immutable" };

type Params = { params: Promise<{ what: string; bucket: string; path: string[] }> };

const nothing = (status = 404) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/**
 * The server's key, for a photo. A legacy service-role key is a JWT and goes
 * as the Bearer token too; a new secret key ("sb_secret_…") goes only as
 * the apikey, which Supabase turns into the service role.
 */
function serverKey(): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return key.startsWith("sb_") ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };
}

/** Storage's address for a file, or null when the request names something it shouldn't. */
async function storageUrl(params: Params["params"], request: Request, what: string, kind: string): Promise<string | null> {
  const p = await params;
  if (p.what !== what || !KNOWN.has(p.bucket) || !fits(what, p.bucket)) return null;
  if (p.path.some((part) => !part || part === "." || part === ".." || part.includes("\\"))) return null;
  const path = p.path.map(encodeURIComponent).join("/");
  const token = new URL(request.url).searchParams.get("token");
  if (!(what in SERVER_READS) && !token) return null;
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  return `${env.supabaseUrl()}/storage/v1/object/${kind}/${p.bucket}/${path}${query}`;
}

export async function GET(request: Request, { params }: Params) {
  const { what, bucket } = await params;
  const byServer = what in SERVER_READS;
  const url = await storageUrl(params, request, what, byServer ? "authenticated" : "sign");
  if (!url || (what !== "see" && !byServer)) return nothing();
  const answer = byServer ? await fetch(url, { headers: serverKey() }) : await fetch(url);
  const type = answer.headers.get("content-type") ?? "";
  if (!answer.ok || !answer.body || !servesAs(bucket, type.split(";")[0].trim())) return nothing();
  return new Response(answer.body, {
    headers: {
      "Content-Type": type,
      // A private picture's link is its own; a photo's address changes with each new photo.
      "Cache-Control": CACHE[what] ?? `private, max-age=${SEE_SECONDS}`,
      // A record opens in the browser's own PDF viewer, named for what it is when saved.
      ...(bucket === RECORDS_BUCKET ? { "Content-Disposition": 'inline; filename="move-out-record.pdf"' } : {}),
    },
  });
}

export async function PUT(request: Request, { params }: Params) {
  const url = await storageUrl(params, request, "up", "upload/sign");
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim();
  // Only the server puts a record, straight into Storage: never through here.
  if (!url || (await params).bucket === RECORDS_BUCKET) return nothing();
  if (!servesAs((await params).bucket, type)) return nothing(415);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > MOST_BYTES) return nothing(413);
  const answer = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": type, apikey: env.supabaseAnonKey(), "x-upsert": "false" },
    body: bytes,
  });
  if (!answer.ok) return nothing(answer.status === 409 ? 409 : 403);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
