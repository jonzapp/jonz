/**
 * Every article, in the list's order, and the list itself as jonz.app/articles
 * shows it: grouped (how-tos, chore charts, comparisons), each with its line.
 * A new article is one function in an article-*.ts file and its place here.
 */
import { ARTICLE_GROUPS, articleFacts, articlePath, type Article, type ArticleGroup } from "./articles";
import { chartArticles } from "./article-charts";
import { compareArticle } from "./article-compare";
import { sharingArticles } from "./article-sharing";
import { troubleArticles } from "./article-trouble";
import type { Words } from "./words-for";

/** Every article, how-tos first, then the charts, then the comparison. */
export function articles(words: Words): Article[] {
  const facts = articleFacts(words);
  return [...sharingArticles(), ...troubleArticles(facts), ...chartArticles(words), compareArticle(facts)];
}

/** The article at this address, or null for none. */
export function findArticle(slug: string, words: Words): Article | null {
  return articles(words).find((a) => a.slug === slug) ?? null;
}

const GROUP_LABEL = {
  sharing: "door.articles.group.sharing",
  charts: "door.articles.group.charts",
  compare: "door.articles.group.compare",
} as const satisfies Record<ArticleGroup, string>;

/** The list's groups, each with its label and its articles in order. */
export function articleGroups(words: Words): { group: ArticleGroup; label: string; articles: Article[] }[] {
  const all = articles(words);
  return ARTICLE_GROUPS.map((group) => ({ group, label: words(GROUP_LABEL[group]), articles: all.filter((a) => a.group === group) }));
}

/** The list as Markdown, for the copy search engines read: its lead, then each group's articles, linked, with their lines. */
export function articleListMarkdown(words: Words): string {
  const groups = articleGroups(words).map(({ label, articles: list }) => `## ${label}\n\n${list.map((a) => `- [${a.title}](${articlePath(a.slug)}): ${a.about}`).join("\n")}`);
  return [`# ${words("door.articles.title")}`, words("door.articles.lead"), ...groups].join("\n\n");
}
