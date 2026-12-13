import { ARTICLE_SLUGS, type ArticleMatch } from "@app/core";

/** Articles as the API gives them, for the site's tests: the front door's three and a few more. */
export function sampleArticles(): ArticleMatch[] {
  const article = (slug: string, title: string, name: string, meta: string, topic: string, writtenOn: string): ArticleMatch => ({
    slug,
    title,
    name,
    meta,
    about: `${title}, in a line.`,
    topic,
    writtenOn,
    updatedOn: null,
    snippet: null,
  });
  return [
    article(ARTICLE_SLUGS.splitFairly, "How to split chores fairly with housemates", "Split chores fairly", "Five steps for any shared house", "sharing", "2026-12-12"),
    article(ARTICLE_SLUGS.checklist, "A cleaning checklist for a shared house", "Cleaning checklist", "Each room's jobs, and how often", "sharing", "2026-12-11"),
    article(ARTICLE_SLUGS.chart, "A fair chore chart for 2 to 6 housemates", "Chore chart for housemates", "A month for 2 to 6, worked out fairly", "charts", "2026-12-10"),
    article(ARTICLE_SLUGS.compare, "Jonz vs Flatastic, Sweepy and Tody", "Compared with other apps", "Flatastic, Sweepy and Tody", "compare", "2026-12-09"),
    article("who-takes-the-bins-out", "Who takes the bins out?", "Who takes the bins out", "Jobs with no set day", "sharing", "2026-12-08"),
  ];
}
