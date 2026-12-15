import { APPLE_SIGN_IN_SCRIPT } from '@app/core';

import type * as AppleWeb from './apple.web';

jest.mock('./supabase', () => ({
  supabase: { auth: { signInWithIdToken: jest.fn() } },
  authBase: () => 'https://jonz.app',
}));
jest.mock('./v1', () => ({ callV1: jest.fn() }));
jest.mock('./nonce', () => {
  let count = 0;
  return {
    appleNonce: jest.fn(async () => {
      count += 1;
      return { raw: `raw-${count}`, hashed: `hashed-${count}` };
    }),
  };
});

type Fresh = typeof AppleWeb & {
  signInWithIdToken: jest.Mock;
  callV1: jest.Mock;
};

/** apple.web.ts loaded afresh (nothing loaded or prepared), with its mocks to inspect. */
function fresh(): Fresh {
  let loaded!: Fresh;
  jest.isolateModules(() => {
    loaded = {
      ...jest.requireActual<typeof AppleWeb>('./apple.web'),
      signInWithIdToken: jest.requireMock<{ supabase: { auth: { signInWithIdToken: jest.Mock } } }>('./supabase').supabase.auth.signInWithIdToken,
      callV1: jest.requireMock<{ callV1: jest.Mock }>('./v1').callV1,
    };
  });
  loaded.signInWithIdToken.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
  loaded.callV1.mockResolvedValue(null);
  return loaded;
}

const appleAuth = { init: jest.fn(), signIn: jest.fn() };
const appended: { src: string; onload?: () => void; onerror?: () => void }[] = [];
let settings: { ok: boolean; external?: Record<string, boolean> };

beforeEach(() => {
  jest.clearAllMocks();
  appended.length = 0;
  settings = { ok: true, external: { apple: true, google: true } };
  // Apple's script "loads" by putting AppleID on the window.
  const page = { location: { origin: 'https://jonz.app' } } as unknown as Window;
  Object.defineProperty(globalThis, 'window', { value: page, configurable: true });
  Object.defineProperty(globalThis, 'document', {
    value: {
      createElement: () => ({}),
      head: {
        appendChild: (script: (typeof appended)[number]) => {
          appended.push(script);
          (window as { AppleID?: unknown }).AppleID = { auth: appleAuth };
          script.onload?.();
        },
      },
    },
    configurable: true,
  });
  globalThis.fetch = jest.fn(async () => ({ ok: settings.ok, json: async () => ({ external: settings.external }) })) as unknown as typeof fetch;
});

const answer = (overrides: object = {}) => ({
  authorization: { id_token: 'apple-id-token', code: 'apple-code' },
  user: { name: { firstName: 'Priya', lastName: 'Shah' } },
  ...overrides,
});

describe('appleSignInAvailable on the web', () => {
  it('is offered once Supabase has Apple switched on, with the box set up for jonz.app', async () => {
    const web = fresh();
    await expect(web.appleSignInAvailable()).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledWith('https://jonz.app/auth/v1/settings');
    expect(appended.map((script) => script.src)).toEqual([APPLE_SIGN_IN_SCRIPT]);
    expect(appleAuth.init).toHaveBeenCalledWith({
      clientId: 'app.jonz.web',
      scope: 'name email',
      redirectURI: 'https://jonz.app/signin',
      nonce: 'hashed-1',
      usePopup: true,
    });
  });

  it("isn't offered, and loads nothing of Apple's, while Apple is switched off", async () => {
    settings.external = { apple: false, google: true };
    const web = fresh();
    await expect(web.appleSignInAvailable()).resolves.toBe(false);
    expect(appended).toEqual([]);
  });

  it("isn't offered when the settings can't be read, or Apple's script fails", async () => {
    settings.ok = false;
    await expect(fresh().appleSignInAvailable()).resolves.toBe(false);

    settings.ok = true;
    (document.head as { appendChild: (script: (typeof appended)[number]) => void }).appendChild = (script) => script.onerror?.();
    await expect(fresh().appleSignInAvailable()).resolves.toBe(false);
  });
});

describe('signInWithApple on the web', () => {
  it("hands Supabase Apple's token with the raw nonce, keeps the name and sends the code as the web", async () => {
    appleAuth.signIn.mockResolvedValue(answer());
    const web = fresh();
    await web.appleSignInAvailable();
    await expect(web.signInWithApple()).resolves.toBe('signed-in');
    expect(web.signInWithIdToken).toHaveBeenCalledWith({ provider: 'apple', token: 'apple-id-token', nonce: 'raw-1' });
    expect(web.callV1).toHaveBeenCalledWith('set_my_name', { name: 'Priya Shah' });
    expect(web.callV1).toHaveBeenCalledWith('keep_apple_sign_in', { code: 'apple-code', client: 'web' });
  });

  it('opens the box from what was ready, then readies a new nonce for the next tap', async () => {
    appleAuth.signIn.mockResolvedValue(answer({ user: undefined }));
    const web = fresh();
    await web.appleSignInAvailable();
    await web.signInWithApple();
    await web.signInWithApple();
    expect(web.signInWithIdToken.mock.calls.map(([call]) => call.nonce)).toEqual(['raw-1', 'raw-2']);
    expect(appleAuth.init.mock.calls.map(([config]) => config.nonce)).toEqual(['hashed-1', 'hashed-2', 'hashed-3']);
    // Apple's script loads once.
    expect(appended).toHaveLength(1);
    // No name after the first time: nothing to keep.
    expect(web.callV1.mock.calls.filter(([name]) => name === 'set_my_name')).toEqual([]);
  });

  it.each(['popup_closed_by_user', 'user_cancelled_authorize'])('treats %s as cancelled', async (error) => {
    appleAuth.signIn.mockRejectedValue({ error });
    const web = fresh();
    await web.appleSignInAvailable();
    await expect(web.signInWithApple()).resolves.toBe('cancelled');
    expect(web.signInWithIdToken).not.toHaveBeenCalled();
  });

  it("fails when the browser blocks Apple's box, or Apple sends no token", async () => {
    const web = fresh();
    await web.appleSignInAvailable();
    appleAuth.signIn.mockRejectedValueOnce({ error: 'popup_blocked_by_browser' });
    await expect(web.signInWithApple()).rejects.toThrow('popup_blocked_by_browser');
    appleAuth.signIn.mockResolvedValueOnce(answer({ authorization: { code: 'apple-code' } }));
    await expect(web.signInWithApple()).rejects.toThrow('Apple sent no identity token.');
    expect(web.signInWithIdToken).not.toHaveBeenCalled();
  });
});
