import { effortPictureMarkup, signPictureMarkup, stepPictureMarkup, type EffortPicture, type SignPicture, type StepPicture } from "@app/core";

// The articles' road-sign pictures (Glyn's pick, 13 Dec 2026; docs/style/site.md),
// drawn in core (pictograms.ts) so the site and the API's pictures share them:
// solid ink in the page's colour, with its amber from --amber. Each fits a
// 100 x 100 box; which article carries which is core's (articlePicture).

export type { StepPicture };

function Pictogram({ markup, className }: { markup: string; className?: string }) {
  return <svg className={className} viewBox="0 0 100 100" aria-hidden focusable="false" dangerouslySetInnerHTML={{ __html: markup }} />;
}

/** A step's picture in a diagram, as the road signs draw them. */
export function StepPictogram({ picture }: { picture: StepPicture }) {
  return <Pictogram markup={stepPictureMarkup(picture)} />;
}

/** An article's road-sign picture; people shows as many housemates as count. */
export function SignPictogram({ picture, count = 1, className }: { picture: SignPicture; count?: number; className?: string }) {
  return <Pictogram markup={signPictureMarkup(picture, count)} className={className} />;
}

/** A job's picture in How much is a point. */
export function EffortPictogram({ picture }: { picture: EffortPicture }) {
  return <Pictogram markup={effortPictureMarkup(picture)} />;
}
