import { describe, expect, it } from "vitest";

import { AccountSettings, readSettings, settingsOnSignIn, type DeviceSettings } from "./account-settings";

const ME = "me";
const EARLY = "2026-12-01T09:00:00.000Z";
const LATE = "2026-12-05T09:00:00.000Z";

const device = (settings: AccountSettings, userId: string | null = ME): DeviceSettings => ({ userId, settings });

describe("readSettings", () => {
  it("reads each setting it knows", () => {
    expect(readSettings({ look: "dark", railFolded: true, toursSeen: ["today"], closedNotices: { n1: EARLY } })).toEqual({
      look: "dark",
      railFolded: true,
      toursSeen: ["today"],
      closedNotices: { n1: EARLY },
    });
  });

  it("leaves out one that doesn't read right, and keeps the rest", () => {
    expect(readSettings({ look: "purple", railFolded: "yes", reminderOfferAnswered: true, gone: 1 })).toEqual({ reminderOfferAnswered: true });
  });

  it("reads nothing from what isn't a document", () => {
    expect(readSettings(null)).toEqual({});
    expect(readSettings("dark")).toEqual({});
    expect(readSettings(["dark"])).toEqual({});
  });
});

describe("AccountSettings", () => {
  it("takes only real looks and times", () => {
    expect(AccountSettings.safeParse({ look: "light" }).success).toBe(true);
    expect(AccountSettings.safeParse({ look: "dim" }).success).toBe(false);
    expect(AccountSettings.safeParse({ closedNotices: { n1: "yesterday" } }).success).toBe(false);
  });

  it("refuses more closed notices than it keeps", () => {
    const many = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`n${i}`, EARLY]));
    expect(AccountSettings.safeParse({ closedNotices: many }).success).toBe(false);
  });
});

describe("settingsOnSignIn", () => {
  it("saves this device's settings to an account that has none", () => {
    const here: AccountSettings = { look: "dark", railFolded: true, reminderOfferAnswered: true, closedNotices: { n1: EARLY } };
    expect(settingsOnSignIn(device(here, null), null, ME)).toEqual({ settings: here, toSave: here });
  });

  it("uses the account's choice over this device's, and saves nothing", () => {
    expect(settingsOnSignIn(device({ look: "dark", railFolded: false }), { look: "light", railFolded: true }, ME)).toEqual({
      settings: { look: "light", railFolded: true },
      toSave: {},
    });
  });

  it("fills in a choice the account hasn't made from this device", () => {
    expect(settingsOnSignIn(device({ look: "dark", railFolded: true }), { look: "light" }, ME)).toEqual({
      settings: { look: "light", railFolded: true },
      toSave: { railFolded: true },
    });
  });

  it("puts what's been seen on the account and this device together", () => {
    const here = device({ toursSeen: ["week", "today"], tourOfferAnswered: false, reminderOfferAnswered: true });
    const { settings, toSave } = settingsOnSignIn(here, { toursSeen: ["today"], tourOfferAnswered: true }, ME);
    expect(settings).toEqual({ toursSeen: ["today", "week"], tourOfferAnswered: true, reminderOfferAnswered: true });
    expect(toSave).toEqual({ toursSeen: ["today", "week"], reminderOfferAnswered: true });
  });

  it("keeps each closed notice at the later time it was closed", () => {
    const here = device({ closedNotices: { n1: LATE, n2: EARLY } });
    const { settings, toSave } = settingsOnSignIn(here, { closedNotices: { n1: EARLY, n3: LATE } }, ME);
    expect(settings.closedNotices).toEqual({ n1: LATE, n3: LATE, n2: EARLY });
    expect(toSave).toEqual({ closedNotices: { n1: LATE, n3: LATE, n2: EARLY } });
  });

  it("takes only the choices from a device someone else last used, not what they'd seen", () => {
    const theirs = device({ look: "dark", toursSeen: ["today"], reminderOfferAnswered: true, closedNotices: { n1: EARLY } }, "someone-else");
    expect(settingsOnSignIn(theirs, { tourOfferAnswered: true }, ME)).toEqual({
      settings: { look: "dark", tourOfferAnswered: true },
      toSave: { look: "dark" },
    });
  });

  it("changes nothing when the device and the account agree", () => {
    const same: AccountSettings = { look: "system", toursSeen: ["today"], closedNotices: { n1: EARLY } };
    expect(settingsOnSignIn(device(same), same, ME)).toEqual({ settings: same, toSave: {} });
  });
});
