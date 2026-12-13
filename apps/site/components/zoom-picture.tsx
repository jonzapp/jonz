"use client";

import { wordsFor } from "@app/core";
import { XIcon } from "lucide-react";
import { useRef } from "react";

// An article's picture, which a tap shows full screen (docs/specs/site.md,
// "Articles"): the browser's own dialog, so Escape, Back on a phone and
// the screen reader's modal reading all come with it. A tap anywhere on
// it, or Close, puts it away.

const WORDS = wordsFor("en", "housemates");

/** One picture: in the words at its own size and shape, and full screen when tapped. */
export function ZoomPicture({ src, alt, width, height }: { src: string; alt: string; width?: number; height?: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="zoom" onClick={() => dialog.current?.showModal()} aria-label={WORDS("site.articles.zoom")}>
        <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" />
      </button>
      <dialog ref={dialog} className="zoomed" onClick={() => dialog.current?.close()} aria-label={alt || WORDS("site.articles.zoom")}>
        <img src={src} alt={alt} width={width} height={height} />
        <button type="button" className="zoomclose" onClick={() => dialog.current?.close()} aria-label={WORDS("site.articles.zoomClose")}>
          <XIcon size={24} strokeWidth={2.5} aria-hidden />
        </button>
      </dialog>
    </>
  );
}
