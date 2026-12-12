import { ArrowRightIcon, ScrollTextIcon, ShuffleIcon } from "lucide-react";

import type { ArticleCard, frontDoor } from "@/lib/front-door";

import { Sign } from "./sign";

type Door = ReturnType<typeof frontDoor>;

const TOOL_ICONS = { split: ShuffleIcon, rules: ScrollTextIcon } as const;

/** "Go on" at the end of a card or a section's head: words and an arrow. */
function More({ label }: { label: string }) {
  return (
    <span className="more">
      {label} <ArrowRightIcon size={20} strokeWidth={2.5} aria-hidden />
    </span>
  );
}

/** How Jonz works: three phones, cropped to the part each card is about. */
export function How({ how }: { how: Door["how"] }) {
  return (
    <section className="sec">
      <div className="wrap">
        <div className="sechead">
          <h2 className="h2">{how.title}</h2>
          <p className="sub muted">{how.lead}</p>
        </div>
        <div className="grid3">
          {how.cards.map((card, i) => (
            <article key={card.title} className="card">
              <div className={`pic how-${i}`}>
                <img src={card.phone} alt="" loading="lazy" />
              </div>
              <div className="body">
                <h3 className="h3">{card.title}</h3>
                <p className="muted">{card.body}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/** The free tools, each a card that opens it. */
export function Tools({ tools }: { tools: Door["tools"] }) {
  return (
    <section className="sec band" id="tools">
      <div className="wrap">
        <div className="sechead">
          <h2 className="h2">{tools.title}</h2>
          <p className="sub muted">{tools.lead}</p>
        </div>
        <div className="grid2">
          {tools.cards.map((tool) => {
            const Icon = TOOL_ICONS[tool.icon];
            return (
              <a key={tool.go.href} className="tool" href={tool.go.href}>
                <span className="tile">
                  <Icon size={28} aria-hidden />
                </span>
                <h3 className="h3">{tool.title}</h3>
                <p className="muted">{tool.body}</p>
                <More label={tool.go.label} />
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** An article's picture: its sign, an amber plate on the pavement. */
function ArticleSign({ words }: { words: string }) {
  return (
    <div className="thumb">
      <div className="plate">
        <div className="face">
          <Sign size={36} />
          <span className={`words${words.length > 14 ? " long" : ""}`}>{words}</span>
        </div>
      </div>
    </div>
  );
}

/** One article as a card: its sign, title and line. English, as every article is. */
function ArticleCardLink({ article }: { article: ArticleCard }) {
  return (
    <a className="card acard" href={article.href} lang="en">
      <ArticleSign words={article.sign} />
      <div className="body">
        <span className="t">{article.title}</span>
        {article.meta ? <span className="muted small">{article.meta}</span> : null}
      </div>
    </a>
  );
}

/** Three articles, and the way to the rest. */
export function Articles({ articles }: { articles: Door["articles"] }) {
  return (
    <section className="sec">
      <div className="wrap">
        <div className="sechead">
          <h2 className="h2">{articles.title}</h2>
          <a className="more" href={articles.all.href}>
            <More label={articles.all.label} />
          </a>
        </div>
        <div className="grid3">
          {articles.cards.map((article) => (
            <ArticleCardLink key={article.href} article={article} />
          ))}
        </div>
      </div>
    </section>
  );
}

/** The last word before the foot: it's free, and Start. */
export function Cta({ free, start }: { free: string; start: React.ReactNode }) {
  return (
    <section className="canvas">
      <div className="tape thin" />
      <div className="wrap cta">
        <div className="in">
          <h2 className="display">{free}</h2>
          <div className="btns">{start}</div>
        </div>
      </div>
    </section>
  );
}
