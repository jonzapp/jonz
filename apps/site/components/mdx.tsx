import { articleFacts, chartSpreadLine, chartTable, CHART_SHOWS, isChartSize, wordsFor, type ArticleFacts, type ChartShow } from "@app/core";
import { MDXRemote } from "next-mdx-remote/rsc";
import type { ComponentProps, ReactNode } from "react";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";

// An article's words, from the MDX the owner writes on the admin pages
// (docs/specs/articles.md): Markdown with tables, and the site's blocks. JS
// in the MDX ({…}) is left out (next-mdx-remote's default), so a block's
// settings are words: <ChoreChart size="4" show="week" week="1" />.

const FACTS = articleFacts(wordsFor("en", "housemates"));

/** A number from the code, so an article never quotes an old one: <Fact name="stake" />. One it doesn't know says nothing. */
function Fact({ name }: { name?: string }) {
  return name && name in FACTS ? <span>{FACTS[name as keyof ArticleFacts]}</span> : null;
}

/** A table that scrolls on its own on a narrow phone, never the page. */
function Table(props: ComponentProps<"table">) {
  return (
    <div className="tablewrap">
      <table {...props} />
    </div>
  );
}

/**
 * A chore chart worked out by the deal (chore-charts.ts): a house's jobs,
 * one of its weeks, everyone's points, or the line on how even it came out
 * (show="spread", which sits inside a sentence).
 */
function ChoreChart({ size, show, week }: { size?: string; show?: string; week?: string }) {
  const people = Number(size);
  if (!isChartSize(people)) return null;
  if (show === "spread") return <span>{chartSpreadLine(people)}</span>;
  if (!CHART_SHOWS.includes(show as ChartShow)) return null;
  const table = chartTable(people, show as ChartShow, Number(week ?? 1));
  return (
    <Table>
      <thead>
        <tr>
          {table.head.map((cell) => (
            <th key={cell}>{cell}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, i) => (
          <tr key={i}>
            {row.map((cell, j) => (
              <td key={j}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

/** A note set apart from the words around it: <Callout>…</Callout>. */
function Callout({ children }: { children?: ReactNode }) {
  return <aside className="callout">{children}</aside>;
}

/** A picture with what it shows and a line under it: <Figure src="…" alt="…" caption="…" />. */
function Figure({ src, alt, caption }: { src?: string; alt?: string; caption?: string }) {
  if (!src) return null;
  return (
    <figure>
      <img src={src} alt={alt ?? ""} loading="lazy" />
      {caption ? <figcaption className="muted small">{caption}</figcaption> : null}
    </figure>
  );
}

const BLOCKS = { Fact, ChoreChart, Callout, Figure, table: Table };

const OPTIONS = { mdxOptions: { remarkPlugins: [remarkGfm], rehypePlugins: [rehypeSlug] } };

/** An article's MDX, drawn with the site's blocks; headings get the anchors its contents link to. */
export function ArticleWords({ source }: { source: string }) {
  return <MDXRemote source={source} components={BLOCKS} options={OPTIONS} />;
}
