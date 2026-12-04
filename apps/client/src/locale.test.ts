import { getCalendars, getLocales } from 'expo-localization';

import { deviceCurrency, deviceLanguage, deviceTimeZone } from './locale';

jest.mock('expo-localization', () => ({ getCalendars: jest.fn(), getLocales: jest.fn() }));

const calendars = getCalendars as jest.Mock;
const locales = getLocales as jest.Mock;

describe('a new house starts from the phone', () => {
  it("takes the phone's time zone, or London when it won't say", () => {
    calendars.mockReturnValueOnce([{ timeZone: 'America/Toronto' }]);
    expect(deviceTimeZone()).toBe('America/Toronto');
    calendars.mockReturnValueOnce([{ timeZone: null }]);
    expect(deviceTimeZone()).toBe('Europe/London');
    calendars.mockReturnValueOnce([]);
    expect(deviceTimeZone()).toBe('Europe/London');
  });

  it("takes the currency of the zone's country, then the region's, pounds anywhere else", () => {
    const at = (timeZone: string | null, regionCode: string | null) => {
      calendars.mockReturnValueOnce([{ timeZone }]);
      locales.mockReturnValueOnce([{ regionCode }]);
      return deviceCurrency();
    };
    // A US-set phone in London is in pounds; a British one in Chicago, in dollars.
    expect(at('Europe/London', 'US')).toBe('GBP');
    expect(at('America/Chicago', 'GB')).toBe('USD');
    expect(at('America/Toronto', 'CA')).toBe('CAD');
    // A zone Jonz has no currency for goes by the region.
    expect(at('Asia/Tokyo', 'DE')).toBe('EUR');
    expect(at(null, null)).toBe('GBP');
    calendars.mockReturnValueOnce([]);
    locales.mockReturnValueOnce([]);
    expect(deviceCurrency()).toBe('GBP');
  });
});

describe("the phone's language", () => {
  it('reads as one Jonz has, English where it has not got it', () => {
    locales.mockReturnValueOnce([{ languageTag: 'en-CA' }]);
    expect(deviceLanguage()).toBe('en');
    locales.mockReturnValueOnce([{ languageTag: 'fr-FR' }]);
    expect(deviceLanguage()).toBe('fr');
    locales.mockReturnValueOnce([{ languageTag: 'fr-CA' }]);
    expect(deviceLanguage()).toBe('fr');
    locales.mockReturnValueOnce([{ languageTag: 'de-DE' }]);
    expect(deviceLanguage()).toBe('en');
    locales.mockReturnValueOnce([]);
    expect(deviceLanguage()).toBe('en');
    locales.mockImplementationOnce(() => {
      throw new Error('no locales');
    });
    expect(deviceLanguage()).toBe('en');
  });

  it("never takes the test language from a phone set to Android's", () => {
    locales.mockReturnValueOnce([{ languageTag: 'en-XA' }]);
    expect(deviceLanguage()).toBe('en');
  });
});
