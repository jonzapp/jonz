import type { ArticleCard } from "@/lib/front-door";
import { highlight } from "@/lib/articles-list";

import { Sign } from "./sign";
import { RoadSignCard } from "./road-sign";

/** An article's picture: its sign, an amber plate on the pavement, with its short name. */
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

/** Words with what was searched for marked. */
function Marked({ text, q }: { text: string; q: string }) {
  return highlight(text, q).map((piece, i) => (piece.hit ? <mark key={i}>{piece.text}</mark> : piece.text));
}

/** What a list's card can say besides the front door's: the topic over the title, and a search's words around its match. */
export interface ListCard extends ArticleCard {
  topic?: string;
  snippet?: string | null;
}

/**
 * One article as a card: its sign, title and line. English, as every article
 * is. In the list it also names its topic, and a search marks what it found.
 */
export function ArticleCardLink({ article, q = "" }: { article: ListCard; q?: string }) {
  return (
    <a className="card acard" href={article.href} lang="en">
      {process.env.DRAFT_CARDS === "a" ? (
        <RoadSignCard slug={article.href.split("/").pop()!} words={article.sign} />
      ) : (
        <ArticleSign words={article.sign} />
      )}
      <div className="body">
        {article.topic ? <span className="ttag">{article.topic}</span> : null}
        <span className="t">
          <Marked text={article.title} q={q} />
        </span>
        {article.snippet ? (
          <span className="snip">
            <Marked text={article.snippet} q={q} />
          </span>
        ) : article.meta ? (
          <span className="muted small">{article.meta}</span>
        ) : null}
      </div>
    </a>
  );
}
