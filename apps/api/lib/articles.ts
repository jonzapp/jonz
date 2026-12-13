import "server-only";

import { articleFromRow, ArticlePage, articleSnippet, type ArticleMatch, type ArticleRow, type Database } from "@app/core";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import { visitorDbFromPool } from "@/lib/db/scope";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The site's articles, read as a visitor: the table's rules show anyone the
 * published ones and nothing else (supabase/migrations, "articles"). The
 * site (apps/site) reads them through GET /api/articles and
 * /api/articles/[slug], and the link cards' signs through /api/og/article.
 */

const COLUMNS = "slug, title, name, meta, about, topic, written_on, shows_updated, updated_at";

/** The longest search the list takes: more is cut, never refused. */
const SEARCH_MAX = 80;

function visitorDb() {
  const services = () =>
    createClient<Database>(env.supabaseUrl(), env.supabaseAnonKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  return visitorDbFromPool(services) ?? services();
}

type Row = ArticleRow & { body: string };

/** How well an article matches a search: in its title first, then its name, line or summary, then its words. 0 is no match. */
function matchRank(row: Row, query: string): number {
  const has = (text: string) => text.toLowerCase().includes(query);
  if (has(row.title)) return 3;
  if (has(row.name) || has(row.meta) || has(row.about)) return 2;
  return has(row.body) ? 1 : 0;
}

/**
 * Every published article, newest first; with a search, only those it
 * matches, best first, each with a few words around the match. Throws when
 * the database can't answer, so the site keeps the last list it had.
 */
export async function publishedArticles(search: string | null): Promise<ArticleMatch[]> {
  const query = (search ?? "").trim().toLowerCase().slice(0, SEARCH_MAX);
  const read = await visitorDb()
    .from("articles")
    .select(query ? `${COLUMNS}, body` : COLUMNS)
    .order("written_on", { ascending: false })
    .order("title", { ascending: true });
  if (read.error) throw new Error(read.error.message);
  // The columns are named in a string, so their shape is said here.
  const rows = read.data as unknown as Row[];
  if (!query) return rows.map((row) => ({ ...articleFromRow(row), snippet: null }));
  return rows
    .map((row) => ({ row, rank: matchRank(row, query) }))
    .filter(({ rank }) => rank > 0)
    .sort((a, b) => b.rank - a.rank)
    .map(({ row }) => ({ ...articleFromRow(row), snippet: articleSnippet(row.body, query) }));
}

/** A published article at this address; or, for an address it had before, where it is now. */
export async function publishedArticle(slug: string): Promise<{ article: ArticlePage | null; movedTo: string | null }> {
  const db = visitorDb();
  const found = await db.from("articles").select(`${COLUMNS}, body`).eq("slug", slug).maybeSingle();
  if (found.error) throw new Error(found.error.message);
  const row = found.data as unknown as Row | null;
  if (row) return { article: { ...articleFromRow(row), body: row.body }, movedTo: null };
  const moved = await db.from("articles").select("slug").contains("old_slugs", [slug]).limit(1).maybeSingle();
  if (moved.error) throw new Error(moved.error.message);
  return { article: null, movedTo: moved.data?.slug ?? null };
}

/**
 * An article as the editor had it, unsaved edits and all, kept an hour for
 * the site to draw at /articles/preview/<id> (save_article_preview); null
 * once it's gone, or for an id that was never one. Read as the server: only
 * it reads the table, and only by an id nobody can guess.
 */
export async function articlePreview(id: string, now: Date): Promise<ArticlePage | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const found = await createAdminClient()
    .from("article_previews")
    .select("article")
    .eq("id", id)
    .gt("expires_at", now.toISOString())
    .maybeSingle();
  if (found.error) throw new Error(found.error.message);
  const kept = ArticlePage.safeParse((found.data as { article: unknown } | null)?.article);
  return kept.success ? kept.data : null;
}
