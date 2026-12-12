import { z } from "zod";

import { LOOKS } from "./app";

// Your settings, the same on every device (docs/specs/account-settings.md):
// one document of settings by name on your account
// (account_settings.settings), so a new setting is a new name here and
// nothing else: no migration. Each device keeps a copy, so the app opens in
// your look at once, and still has one signed out.

/** Each setting by name. One left out isn't chosen yet: the device's own stands. */
export const AccountSettings = z.object({
  look: z.enum(LOOKS).describe("Day (light), Night (dark), or the same as the phone or computer (system)").optional(),
  railFolded: z.boolean().describe("Whether the side bar on a laptop is folded to its slim width").optional(),
  toursSeen: z.array(z.string().max(40)).max(50).describe("The help tours taken or skipped").optional(),
  tourOfferAnswered: z.boolean().describe("Whether Today's offer of its tour has been answered").optional(),
  reminderOfferAnswered: z.boolean().describe("Whether Today's offer of reminders has been answered").optional(),
  closedNotices: z
    .record(z.string().max(64), z.iso.datetime({ offset: true }))
    .refine((closed) => Object.keys(closed).length <= 100, { message: "Too many closed notices." })
    .describe("The notices at the top of the app that were closed: each notice's id, and when")
    .optional(),
});
export type AccountSettings = z.infer<typeof AccountSettings>;
export type SettingName = keyof AccountSettings;

/**
 * Settings as they were saved, each one that doesn't read right left out
 * rather than losing the rest: an old app's, or one since taken out.
 */
export function readSettings(saved: unknown): AccountSettings {
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
  const named = saved as Record<string, unknown>;
  const read = Object.entries(AccountSettings.shape).flatMap(([name, schema]) => {
    const one = schema.safeParse(named[name]);
    return one.success && one.data !== undefined ? [[name, one.data] as const] : [];
  });
  return Object.fromEntries(read) as AccountSettings;
}

/** A device's copy: the settings, and whose they are (null: kept before anyone's were on their account). */
export interface DeviceSettings {
  userId: string | null;
  settings: AccountSettings;
}

/**
 * Settings a person chooses. Their account's choice wins; one their
 * account hasn't got yet is taken from the device they sign in on, even
 * if someone else chose it there, since it's what that screen shows.
 */
const CHOICES = ["look", "railFolded"] as const satisfies readonly SettingName[];

/**
 * When someone signs in, or comes back to the app: the settings the device
 * uses from now on, and what to save to their account, which is what it
 * didn't have. The account wins each choice it has; what they've seen or
 * put away (tours, offers, notices) is the account's and this device's
 * together, unless this device's copy is someone else's.
 */
export function settingsOnSignIn(device: DeviceSettings, account: AccountSettings | null, userId: string): { settings: AccountSettings; toSave: AccountSettings } {
  const kept = account ?? {};
  const theirs = device.userId === null || device.userId === userId;
  const fromDevice = theirs ? device.settings : pick(device.settings, CHOICES);
  const settings: AccountSettings = { ...fromDevice, ...kept, ...seenTogether(kept, theirs ? device.settings : {}) };
  return { settings, toSave: changesFrom(kept, settings) };
}

/** What's been seen or put away, on the account or this device: both. */
function seenTogether(account: AccountSettings, device: AccountSettings): AccountSettings {
  const together: AccountSettings = {
    toursSeen: union(account.toursSeen, device.toursSeen),
    tourOfferAnswered: either(account.tourOfferAnswered, device.tourOfferAnswered),
    reminderOfferAnswered: either(account.reminderOfferAnswered, device.reminderOfferAnswered),
    closedNotices: laterCloses(account.closedNotices, device.closedNotices),
  };
  return Object.fromEntries(Object.entries(together).filter(([, value]) => value !== undefined)) as AccountSettings;
}

function union(a: readonly string[] | undefined, b: readonly string[] | undefined): string[] | undefined {
  return a === undefined && b === undefined ? undefined : [...new Set([...(a ?? []), ...(b ?? [])])];
}

function either(a: boolean | undefined, b: boolean | undefined): boolean | undefined {
  return a === true || b === true ? true : (a ?? b);
}

/** Each notice closed on either, at the later of the two times. */
function laterCloses(a: Record<string, string> | undefined, b: Record<string, string> | undefined): Record<string, string> | undefined {
  if (a === undefined || b === undefined) return a ?? b;
  const closes = { ...a };
  for (const [id, at] of Object.entries(b)) {
    if (closes[id] === undefined || Date.parse(at) > Date.parse(closes[id])) closes[id] = at;
  }
  return closes;
}

function pick(settings: AccountSettings, names: readonly SettingName[]): AccountSettings {
  return Object.fromEntries(names.filter((name) => settings[name] !== undefined).map((name) => [name, settings[name]])) as AccountSettings;
}

/** The settings in `next` that `saved` hasn't got, or has otherwise. */
function changesFrom(saved: AccountSettings, next: AccountSettings): AccountSettings {
  const names = Object.keys(next) as SettingName[];
  return pick(
    next,
    names.filter((name) => JSON.stringify(saved[name]) !== JSON.stringify(next[name])),
  );
}
