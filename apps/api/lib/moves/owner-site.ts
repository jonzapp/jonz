import "server-only";

import { articlePath, articleProblems, type EditResult, type OwnerMove } from "@app/core";
import { z } from "zod";

import type { ArticleInput } from "@/lib/ai/owner-ask";
import type { Caller } from "@/lib/moves/disputes";

// The owner's Ask Jonz on the site's articles (the admin pages' Site page):
// reading them as the owner's session, and putting a save or a delete on the
// card. The card does it through the editor's own calls (save_article,
// delete_article) when the owner taps.

/** How many articles a search gives Claude. */
const ROWS = 20;
/** How much of one article's MDX Claude reads: the longest so far is a fifth of this. */
const ARTICLE_CHARS = 40_000;

/** The day a time falls on, in the owner's words. */
const day = (iso: string) => iso.slice(0, 10);

/** An article as the editor opens it (owner_article). */
const OwnerArticle = z.object({
  id: z.uuid(),
  slug: z.string(),
  old_slugs: z.array(z.string()),
  title: z.string(),
  name: z.string(),
  meta: z.string(),
  about: z.string(),
  topic: z.string(),
  body: z.string(),
  state: z.string(),
  written_on: z.string(),
  shows_updated: z.boolean(),
  updated_at: z.string(),
});
type OwnerArticle = z.infer<typeof OwnerArticle>;

interface Reading {
  db: Caller["db"];
  fail: (what: string, error: { message: string }) => Error;
}

/** Every article a search finds, drafts too, the last changed first. */
export const ownerArticles = ({ db, fail }: Reading) => async (q: string): Promise<string> => {
  const { data, error } = await db.rpc("owner_articles_page", { p_q: q, p_limit: ROWS + 1 });
  if (error) throw fail("articles", error);
  if (data.length === 0) return "No articles.";
  const lines = data
    .slice(0, ROWS)
    .map((a) => `- “${a.title}”, ${a.state}, topic ${a.topic}, at jonz.app${articlePath(a.slug)}, changed ${day(a.updated_at)} [id ${a.id}]`);
  return [`${lines.length}${data.length > ROWS ? "+" : ""} articles:`, ...lines].join("\n");
};

/** One article whole, as the editor opens it: every field and its words in MDX. */
export const ownerArticle = ({ db, fail }: Reading) => async (id: string): Promise<string> => {
  const found = await readArticle(db, id);
  if (found === "failed") throw fail("article", { message: "the article couldn't be read" });
  if (!found) return "No article has that id: articles gives it.";
  const { body, ...fields } = found;
  const words = body.length > ARTICLE_CHARS ? `${body.slice(0, ARTICLE_CHARS)}…` : body;
  return `The article's fields: ${JSON.stringify(fields)}\n\nIts words, in MDX:\n${words}`;
};

async function readArticle(db: Caller["db"], id: string): Promise<OwnerArticle | null | "failed"> {
  if (!z.uuid().safeParse(id.trim()).success) return null;
  const { data, error } = await db.rpc("owner_article", { p_id: id.trim() });
  if (error) return "failed";
  const parsed = OwnerArticle.safeParse(data);
  return parsed.success ? parsed.data : null;
}

interface Writing {
  db: Caller["db"];
  add: (move: OwnerMove | unknown) => EditResult;
}

const NOT_ONE = { ok: false, said: "No article has that id: articles gives it." } as const;

/** Whether another article has this address now, or had it before. */
async function addressTaken(db: Caller["db"], slug: string, id: string | null): Promise<boolean> {
  const { data, error } = await db.from("articles").select("id, slug, old_slugs");
  if (error) throw new Error(`articles: ${error.message}`);
  return data.some((a) => a.id !== id && (a.slug === slug || a.old_slugs.includes(slug)));
}

/** A save on the card: checked as the editor would (its id, a free address, and nothing the words rules refuse when publishing). */
export const putSaveArticle = ({ db, add }: Writing) => async (a: ArticleInput): Promise<EditResult> => {
  let id: string | null = null;
  if (a.id) {
    const found = await readArticle(db, a.id);
    if (!found || found === "failed") return NOT_ONE;
    id = found.id;
  }
  const slug = a.slug.trim().toLowerCase();
  if (await addressTaken(db, slug, id)) return { ok: false, said: `Another article has the address ${slug}, now or before. Pick another.` };
  const problems = a.state === "published" ? articleProblems(a) : [];
  if (problems.length > 0) return { ok: false, said: `It can't be published like this: ${problems.join(" ")}` };
  const { title, name, meta, about, topic, body, state, writtenOn, showsUpdated } = a;
  return add({ kind: "article_save", article: { articleId: id, slug, title, name, meta, about, topic, body, state, writtenOn, showsUpdated } });
};

/** A delete on the card: only for an article that isn't published, as the page allows. */
export const putDeleteArticle = ({ db, add }: Writing) => async (id: string): Promise<EditResult> => {
  const found = await readArticle(db, id);
  if (!found || found === "failed") return NOT_ONE;
  if (found.state === "published") return { ok: false, said: "It's published: archive it first (save_article with state archived), then delete it." };
  return add({ kind: "article_delete", id: found.id, title: found.title });
};
