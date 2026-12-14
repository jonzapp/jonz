import "server-only";

import { changedPages, type ArticleDraft, type ArticleWhere } from "@app/core";

import type { Caller, Refusal } from "@/lib/moves/disputes";

// Saving an article (save_article): the database function keeps it, and
// says nothing of where it was; this says which of jonz.app's pages the
// save changed, for search engines to be told (lib/indexnow.ts).

/** Where the article is and whether it shows, before the save; null for a new one, or one the person can't see. */
async function whereItWas(caller: Caller, articleId: string | null): Promise<ArticleWhere | null> {
  if (!articleId) return null;
  const { data } = await caller.db.from("articles").select("slug, state").eq("id", articleId).maybeSingle();
  return (data as ArticleWhere | null) ?? null;
}

/** Keeps the article, and gives its id and the pages it changed for readers. */
export async function saveArticle(caller: Caller, draft: ArticleDraft): Promise<{ refusal: Refusal } | { id: string; pages: string[] }> {
  const before = await whereItWas(caller, draft.articleId);
  const { data, error } = await caller.db.rpc("save_article", {
    p_id: draft.articleId,
    p_slug: draft.slug,
    p_title: draft.title,
    p_name: draft.name,
    p_meta: draft.meta,
    p_about: draft.about,
    p_topic: draft.topic,
    p_body: draft.body,
    p_state: draft.state,
    p_written_on: draft.writtenOn,
    p_shows_updated: draft.showsUpdated,
  });
  if (error) return { refusal: error };
  return { id: data, pages: changedPages(before, { slug: draft.slug, state: draft.state }) };
}
