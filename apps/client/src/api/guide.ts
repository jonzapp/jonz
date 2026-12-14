import type { GuidePage, Language } from '@app/core';

import { callV1 } from './v1';

// The guide as it's written (the pages table, read_guide on /v1): each page
// in your language, or English where it isn't written in it yet, with the
// house's numbers still blocks. The guide's screens fill in your house's
// (guideWords in @app/core).

/** The guide's pages, first to last, in this language. */
export function readGuide(language: Language): Promise<GuidePage[]> {
  return callV1('read_guide', { language });
}
