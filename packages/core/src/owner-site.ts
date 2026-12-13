import type { ListFacet } from "./admin-list";
import { slugFrom } from "./owner-articles";
import { SiteSettings } from "./site-settings";

// The owner's Pictures and Site settings pages (docs/specs/owner-admin.md,
// "Site"): the pictures list's filter and rows, a picture's name and size in
// words, and the settings as the form keeps them, tidied before a save so
// a line left empty is the code's own again.

/** Where a picture shows: an article (with its address and state), or one of the front door's places. */
export type PictureUse = { kind: "article"; id: string; title: string; slug: string; state: string } | { kind: "door"; slot: string };

/** A picture as the admin list shows it (owner_pictures_page). */
export interface OwnerPictureRow {
  id: string;
  path: string;
  name: string;
  alt: string;
  width: number;
  height: number;
  bytes: number;
  uses: PictureUse[];
  createdAt: string;
  updatedAt: string;
}

/** The pictures list's filter: whether a page shows it. */
export const PICTURE_FACETS: readonly ListFacet[] = [
  {
    key: "used",
    label: "Used",
    options: [
      { value: "any", label: "Used or not" },
      { value: "yes", label: "Used", words: ["used", "shown"] },
      { value: "no", label: "Not used", words: ["unused", "spare"] },
    ],
  },
];

/**
 * The most a picture may be: its name and what it shows (as
 * save_site_picture takes them), its longest edge once shrunk, and its
 * file (the API takes up to 4 MB).
 */
export const PICTURE_MOST = { name: 80, alt: 200, edge: 2400, bytes: 4 * 1024 * 1024 } as const;

/** A file's size in words: "640 KB", "1.2 MB". */
export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** A new picture's name, from its file's: "today-on-a-phone.png" is "today on a phone". */
export function pictureName(file: string): string {
  const bare = file.replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]+$/i, "");
  const words = bare.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return (words || "Picture").slice(0, PICTURE_MOST.name);
}

/** A picture's shape in words: "1080 × 2340". */
export const pictureShape = (picture: { width: number; height: number }): string => `${picture.width} × ${picture.height}`;

type Tidy = string | string[] | { [name: string]: Tidy } | Tidy[] | undefined;

/** A value with its words trimmed, and every empty line, list or group taken out. */
function tidy(value: unknown): Tidy {
  if (typeof value === "string") return value.trim() || undefined;
  if (Array.isArray(value)) {
    const kept = value.map(tidy).filter((v) => v !== undefined) as Tidy[];
    return kept.length ? (kept as Tidy) : undefined;
  }
  if (value && typeof value === "object") {
    const kept = Object.entries(value).flatMap(([name, v]) => {
      const t = tidy(v);
      return t === undefined ? [] : [[name, t] as const];
    });
    return kept.length ? Object.fromEntries(kept) : undefined;
  }
  return undefined;
}

/** The settings as the form has them, made ready to save: a line left empty is taken out, so the site says the code's own there. */
export function tidySettings(settings: SiteSettings): SiteSettings {
  return (tidy(settings) ?? {}) as SiteSettings;
}

/** What stops the settings saving, if anything: two topics with one name, or a line the site can't take. */
export function siteSettingsProblem(settings: SiteSettings): "topicTwice" | "unreadable" | null {
  const names = (settings.topics ?? []).map((t) => t.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) return "topicTwice";
  return SiteSettings.safeParse(settings).success ? null : "unreadable";
}

/** A new topic, named by the owner: its address made from its name, once; renaming it later keeps the address its articles use. */
export function newTopic(name: string, taken: readonly string[]): { slug: string; name: string } {
  const base = slugFrom(name).slice(0, 36).replace(/-+$/, "") || "topic";
  let slug = base;
  for (let n = 2; taken.includes(slug); n += 1) slug = `${base}-${n}`;
  return { slug, name: name.trim() };
}
