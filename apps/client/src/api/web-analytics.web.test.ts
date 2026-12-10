import { inject } from '@vercel/analytics';

import { startWebAnalytics } from './web-analytics.web';

jest.mock('@vercel/analytics', () => ({ inject: jest.fn() }));

const injected = inject as jest.Mock;
const CONFIG = '{"analytics":{"scriptSrc":"/a1b2/script.js","viewEndpoint":"/a1b2/view"}}';

const visit = (hostname: string) =>
  Object.defineProperty(globalThis, 'window', { value: { location: { hostname } }, configurable: true });

const saved = { dev: (globalThis as { __DEV__?: boolean }).__DEV__, env: { ...process.env } };

beforeEach(() => {
  injected.mockReset();
  (globalThis as { __DEV__?: boolean }).__DEV__ = false;
  delete process.env.EXPO_PUBLIC_VERCEL_OBSERVABILITY_CLIENT_CONFIG;
  delete process.env.EXPO_PUBLIC_VERCEL_OBSERVABILITY_BASEPATH;
});

afterAll(() => {
  (globalThis as { __DEV__?: boolean }).__DEV__ = saved.dev;
  process.env = saved.env;
});

describe('counting page views on the web', () => {
  it("uses the counter's own addresses when the build was given them", () => {
    process.env.EXPO_PUBLIC_VERCEL_OBSERVABILITY_CLIENT_CONFIG = CONFIG;
    process.env.EXPO_PUBLIC_VERCEL_OBSERVABILITY_BASEPATH = '/a1b2';
    visit('jonz.app');
    startWebAnalytics();
    expect(injected).toHaveBeenCalledWith(expect.objectContaining({ mode: 'production', basePath: '/a1b2' }), CONFIG);
  });

  it("falls back to Vercel's shared address on a build without them", () => {
    visit('staging.jonz.app');
    startWebAnalytics();
    const [props, config] = injected.mock.calls[0];
    expect(props).not.toHaveProperty('basePath');
    expect(config).toBeUndefined();
  });

  it("sends each view's address cleaned, and leaves the owner's pages out", () => {
    visit('jonz.app');
    startWebAnalytics();
    const { beforeSend } = injected.mock.calls[0][0];
    expect(beforeSend({ type: 'pageview', url: 'https://jonz.app/join/AB3DEF7H?utm_source=reddit&x=1' }).url).toBe(
      'https://jonz.app/join/[joinCode]?utm_source=reddit',
    );
    expect(beforeSend({ type: 'pageview', url: 'https://jonz.app/admin/houses' })).toBeNull();
  });

  it("counts nothing on a laptop's own build or in development", () => {
    visit('localhost');
    startWebAnalytics();
    visit('jonz.app');
    (globalThis as { __DEV__?: boolean }).__DEV__ = true;
    startWebAnalytics();
    expect(injected).not.toHaveBeenCalled();
  });
});
