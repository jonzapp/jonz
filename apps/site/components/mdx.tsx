import { articleFacts, chartSpreadLine, chartTable, CHART_SHOWS, isChartSize, wordsFor, type ArticleFacts, type ChartShow, type SitePictures } from "@app/core";
import { MDXRemote } from "next-mdx-remote/rsc";
import type { ComponentProps, ReactNode } from "react";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";

import { Signpost } from "@/components/signpost";
import { Diagram } from "@/components/visuals";
import { ZoomPicture } from "@/components/zoom-picture";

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

/** What a <Figure> can say: one of the site's pictures by its id (Pictures on the admin pages), or a file's address with what it shows; and a line under it. */
interface FigureProps {
  picture?: string;
  src?: string;
  alt?: string;
  caption?: string;
}

/**
 * A picture with a line under it: <Figure picture="<id>" caption="…" />,
 * drawn at its own size and shape so the words don't jump as it loads, and
 * saying what it shows from its Pictures entry; a tap shows it full screen.
 * One that's gone says nothing.
 */
function figure(pictures: SitePictures) {
  return function Figure({ picture, src, alt, caption }: FigureProps) {
    const chosen = picture ? pictures[picture] : undefined;
    const shown = chosen ?? (src ? { src, alt: alt ?? "", width: undefined, height: undefined } : null);
    if (!shown) return null;
    return (
      <figure>
        <ZoomPicture src={shown.src} alt={alt ?? shown.alt} width={shown.width} height={shown.height} />
        {caption ? <figcaption className="muted small">{caption}</figcaption> : null}
      </figure>
    );
  };
}

const OPTIONS = { mdxOptions: { remarkPlugins: [remarkGfm], rehypePlugins: [rehypeSlug] } };

/** An article's MDX, drawn with the site's blocks and the pictures it shows; headings get the anchors its contents link to. */
export function ArticleWords({ source, pictures = {} }: { source: string; pictures?: SitePictures }) {
  const blocks = { Fact, ChoreChart, Callout, Diagram, Signpost, Figure: figure(pictures), table: Table };
  return <MDXRemote source={source} components={blocks} options={OPTIONS} />;
}
