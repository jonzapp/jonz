import { TURNSTILE_SITE_KEY } from '@app/core';

import { turnstilePage } from './turnstile';

describe('the bot check', () => {
  it("gives a phone's web view the widget, shown only when it needs a tap", () => {
    const page = turnstilePage(TURNSTILE_SITE_KEY, 'dark');
    expect(page).toContain('challenges.cloudflare.com/turnstile/v0/api.js');
    expect(page).toContain(`"sitekey":"${TURNSTILE_SITE_KEY}"`);
    expect(page).toContain('"appearance":"interaction-only"');
    expect(page).toContain('"theme":"dark"');
    expect(page).toContain('ReactNativeWebView.postMessage');
  });
});
