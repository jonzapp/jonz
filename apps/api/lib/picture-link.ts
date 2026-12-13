import "server-only";

import { PICTURE_MOST } from "@app/core";
import { Problem } from "@app/server";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import sharp from "sharp";

// A site picture from a link (site_picture_from_link): Claude, over MCP,
// can't hand Jonz a file, so it names one on the web and the API fetches
// it. Only https, only to the open internet (never this server's own
// network: every address a name points at is checked as it connects, on
// every redirect), at most MOST_DOWNLOAD bytes, in FETCH_MS. Then it must
// be a JPEG, PNG or WebP picture, which is made at most PICTURE_MOST.edge a
// side and saved again, which also drops whatever the camera wrote in it
// (where it was taken).

/** The most a link may send: a big picture, before it's made smaller. */
const MOST_DOWNLOAD = 20 * 1024 * 1024;
const FETCH_MS = 10_000;
const MOST_REDIRECTS = 3;
/** Pixels sharp will open: more is a picture made to choke it. */
const MOST_PIXELS = 60_000_000;

/** The addresses a link may never reach: this machine, private networks, and the rest that aren't the internet. */
const NOT_THE_INTERNET = (() => {
  const list = new BlockList();
  const v4: [string, number][] = [
    ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
    ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
    ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
  ];
  for (const [net, prefix] of v4) list.addSubnet(net, prefix, "ipv4");
  // ::/96 holds :: and ::1 and the old IPv4-compatible form; 2002::/16 (6to4) and 2001::/32 (Teredo) carry an IPv4 address inside.
  const v6: [string, number][] = [["::", 96], ["64:ff9b::", 96], ["100::", 64], ["2001::", 32], ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]];
  for (const [net, prefix] of v6) list.addSubnet(net, prefix, "ipv6");
  return list;
})();

/** Whether an address is on the open internet (IPv4 inside IPv6 is checked as IPv4). */
export function onTheInternet(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  return !NOT_THE_INTERNET.check(address, family === 4 ? "ipv4" : "ipv6");
}

const refused = (message: string) => new Problem("invalid_input", message);

/** The link, if it's one Jonz may fetch: https, no password in it, the usual port. */
export function linkToFetch(link: string): URL {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw refused("That isn't a link.");
  }
  if (url.protocol !== "https:") throw refused("The link must start with https://.");
  if (url.username || url.password) throw refused("The link can't have a name or password in it.");
  if (url.port && url.port !== "443") throw refused("The link must use the usual https port.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !onTheInternet(host)) throw refused("That link isn't on the internet.");
  if (!isIP(host) && !host.includes(".")) throw refused("That link isn't on the internet.");
  return url;
}

type LookupDone = (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/** Looks a name up as it connects, and refuses it if any address it gives isn't on the internet. */
function internetOnly(hostname: string, options: { all?: boolean }, done: LookupDone) {
  dnsLookup(hostname, { all: true }, (error, addresses) => {
    if (error) return done(error, []);
    if (addresses.length === 0 || addresses.some((a) => !onTheInternet(a.address))) {
      return done(Object.assign(new Error("not_on_the_internet"), { code: "ENOTFOUND" }), []);
    }
    if (options.all) return done(null, addresses);
    done(null, addresses[0].address, addresses[0].family);
  });
}

/** One GET: the answer's status, where it redirects, its type and its bytes (up to MOST_DOWNLOAD). */
function get(url: URL): Promise<{ status: number; location: string | null; type: string; bytes: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { lookup: internetOnly as never, timeout: FETCH_MS, headers: { accept: "image/jpeg,image/png,image/webp", "user-agent": "Jonz-picture-fetch/1" } }, (res) => {
      const status = res.statusCode ?? 0;
      const location = res.headers.location ?? null;
      if (status >= 300 && status < 400) {
        res.resume();
        return resolve({ status, location, type: "", bytes: Buffer.alloc(0) });
      }
      if (Number(res.headers["content-length"] ?? 0) > MOST_DOWNLOAD) {
        req.destroy();
        return reject(refused("That picture is too big to fetch (20 MB at most)."));
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MOST_DOWNLOAD) {
          req.destroy();
          reject(refused("That picture is too big to fetch (20 MB at most)."));
        } else chunks.push(chunk);
      });
      res.on("end", () => resolve({ status, location, type: String(res.headers["content-type"] ?? ""), bytes: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(refused("That link took too long to answer.")));
    req.on("error", (error) => reject(error instanceof Problem ? error : refused("Jonz couldn't fetch that link.")));
  });
}

/** The bytes a link answers with, following up to MOST_REDIRECTS redirects, each one checked again. */
export async function fetchPicture(link: string): Promise<Buffer> {
  let url = linkToFetch(link);
  for (let hop = 0; hop <= MOST_REDIRECTS; hop++) {
    const answer = await get(url);
    if (answer.status >= 300 && answer.status < 400) {
      if (!answer.location) throw refused("Jonz couldn't fetch that link.");
      url = linkToFetch(new URL(answer.location, url).toString());
      continue;
    }
    if (answer.status !== 200) throw refused(`That link answered ${answer.status}, not a picture.`);
    return answer.bytes;
  }
  throw refused("That link redirects too many times.");
}

/** A picture ready to keep: its bytes, file ending, type and size. */
export interface FittedPicture {
  bytes: Buffer;
  ext: "jpg" | "webp";
  type: "image/jpeg" | "image/webp";
  width: number;
  height: number;
}

/**
 * Checks the bytes are a JPEG, PNG or WebP picture and makes it fit: turned
 * the way the camera held it, at most PICTURE_MOST.edge a side, saved again
 * (a JPEG as a JPEG, the rest as WebP, which keeps see-through parts), and
 * under PICTURE_MOST.bytes.
 */
export async function fitPicture(bytes: Buffer): Promise<FittedPicture> {
  let meta: sharp.Metadata;
  try {
    meta = await sharp(bytes, { limitInputPixels: MOST_PIXELS }).metadata();
  } catch {
    throw refused("That link isn't a picture Jonz can read.");
  }
  if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) throw refused("The picture must be a JPEG, PNG or WebP.");
  const jpeg = meta.format === "jpeg";
  for (const quality of [85, 70, 55]) {
    const shaped = sharp(bytes, { limitInputPixels: MOST_PIXELS })
      .rotate()
      .resize({ width: PICTURE_MOST.edge, height: PICTURE_MOST.edge, fit: "inside", withoutEnlargement: true });
    const { data, info } = await (jpeg ? shaped.jpeg({ quality, mozjpeg: true }) : shaped.webp({ quality })).toBuffer({ resolveWithObject: true });
    if (data.length <= PICTURE_MOST.bytes) {
      return jpeg
        ? { bytes: data, ext: "jpg", type: "image/jpeg", width: info.width, height: info.height }
        : { bytes: data, ext: "webp", type: "image/webp", width: info.width, height: info.height };
    }
  }
  throw refused("That picture is still too big once made smaller.");
}
