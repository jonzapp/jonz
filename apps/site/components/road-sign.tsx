import { articlePicture } from "@app/core";

import { SignPictogram } from "./pictograms";
import { Sign } from "./sign";

// Each article's road sign (Glyn's pick, 13 Dec 2026; docs/style/site.md): on
// its card, and on a post at the top of the article. An article with no
// picture yet carries the J where its picture goes.

/** The sign's picture: the article's road-sign picture, or the J. */
function Picture({ slug, size }: { slug: string; size: number }) {
  const sign = articlePicture(slug);
  return sign ? <SignPictogram picture={sign.picture} count={sign.count} className="picto" /> : <Sign size={size} />;
}

/** A card's picture: the amber sign with the article's picture, its short name, and the J in the corner. */
export function RoadSignCard({ slug, words }: { slug: string; words: string }) {
  const pictured = articlePicture(slug) !== null;
  return (
    <div className="thumb">
      <div className="plate">
        <div className="face rs">
          <Picture slug={slug} size={36} />
          {pictured ? (
            <span className="j">
              <Sign size={22} />
            </span>
          ) : null}
          <span className={`words${words.length > 14 ? " long" : ""}`}>{words}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * The top of an article: its road sign on a post, with a plate under it
 * carrying its line, as a road sign has, standing on the pavement.
 */
export function RoadSignPost({ slug, words, line }: { slug: string; words: string; line?: string | null }) {
  return (
    <div className="post" aria-hidden>
      <div className="postsign">
        <div className="pface">
          <Picture slug={slug} size={64} />
          <div className="pwords">
            {articlePicture(slug) ? (
              <span className="j">
                <Sign size={26} />
              </span>
            ) : null}
            <span>{words}</span>
          </div>
        </div>
      </div>
      {line ? <div className="postplate">{line}</div> : null}
      <span className="pole" />
    </div>
  );
}
