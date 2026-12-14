import { GuideResponse, type GuidePage, type Language } from '@app/core';

import { apiBase } from './base';

// The guide as it's written (the pages table): each page in your language,
// or English where it isn't written in it yet, with the house's numbers still
// blocks. The guide's screens fill in your house's (guideWords in @app/core).
// It's the same published guide the site's open guide reads, so anyone may
// read it and the call carries no token.

/** GET /api/guide: the guide's pages, first to last, in this language. Throws when it can't be read. */
export async function readGuide(language: Language): Promise<GuidePage[]> {
  const response = await fetch(`${apiBase()}/api/guide?lang=${encodeURIComponent(language)}`);
  if (!response.ok) throw new Error(`guide ${response.status}`);
  return GuideResponse.parse(await response.json()).pages;
}
