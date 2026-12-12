import { SIGNED_IN_COOKIE, SIGNED_IN_MAX_AGE } from '@app/core';

import { markSignedIn } from './signed-in-mark.web';

// The site's front door reads this cookie to send someone signed in on to /today.
const page = (protocol: string) => {
  const jar = { cookie: '' };
  Object.defineProperty(globalThis, 'window', { value: { location: { protocol } }, configurable: true });
  Object.defineProperty(globalThis, 'document', { value: jar, configurable: true });
  return jar;
};

describe("the site's signed-in cookie", () => {
  it('says only that someone is signed in, for 400 days, on https only', () => {
    const jar = page('https:');
    markSignedIn(true);
    expect(jar.cookie).toBe(`${SIGNED_IN_COOKIE}=1; Max-Age=${SIGNED_IN_MAX_AGE}; Path=/; SameSite=Lax; Secure`);
  });

  it('is cleared when the session ends', () => {
    const jar = page('https:');
    markSignedIn(false);
    expect(jar.cookie).toBe(`${SIGNED_IN_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax; Secure`);
  });

  it('works on a laptop’s own build, over http', () => {
    const jar = page('http:');
    markSignedIn(true);
    expect(jar.cookie).not.toContain('Secure');
  });
});
