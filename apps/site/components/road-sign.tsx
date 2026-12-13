import { Pictogram } from "./pictograms";
import { Sign } from "./sign";

// DRAFT for Glyn's pick (13 Dec 2026): each article's road sign, on its card
// in the list and at the top of the article.

/** A card's picture: the amber sign with the article's road-sign picture, its short name, and the J in the corner. */
export function RoadSignCard({ slug, words }: { slug: string; words: string }) {
  return (
    <div className="thumb">
      <div className="plate">
        <div className="face rs">
          <Pictogram slug={slug} className="picto" />
          <span className="j">
            <Sign size={22} />
          </span>
          <span className={`words${words.length > 14 ? " long" : ""}`}>{words}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * The top of an article: its road sign on a post, with a plate under it
 * carrying one line, as a road sign has; standing on the pavement.
 */
export function RoadSignPost({ slug, words, line }: { slug: string; words: string; line?: string | null }) {
  return (
    <div className="post" aria-hidden>
      <div className="postsign">
        <div className="pface">
          <Pictogram slug={slug} className="picto" />
          <div className="pwords">
            <span className="j">
              <Sign size={26} />
            </span>
            <span>{words}</span>
          </div>
        </div>
      </div>
      {line ? <div className="postplate">{line}</div> : null}
      <span className="pole" />
    </div>
  );
}
