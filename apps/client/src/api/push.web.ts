
import type { ReminderSupport } from './push';
import { callV1 } from './v1';

// Reminders on this device, in a browser: a push subscription with the web's
// VAPID public key and its service worker (/sw.js, from public/), saved as
// your own row in push_subscriptions, which the tick sends to. The same key,
// path and scope as the web's, so a browser subscribed there stays so here.

const VAPID_PUBLIC_KEY = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY ?? '';
const WORKER = '/sw.js';

/** The first iOS whose home screen apps take web pushes, as [major, minor]. */
const HOME_SCREEN_PUSH = [16, 4] as const;

/**
 * Whether reminders can be offered: not without a key, and not in a browser
 * that can't take them. An iPhone or iPad's browser can't itself, but the
 * same page opened from its home screen can.
 */
export function reminderSupport(): ReminderSupport {
  if (!VAPID_PUBLIC_KEY) return 'none';
  if (typeof navigator === 'undefined') return 'unsupported';
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'ready';
  return canGoOnHomeScreen() ? 'homeScreen' : 'unsupported';
}

/** Which Apple device this is, for the words of the home screen's steps: an iPad says it's a Mac with a touchscreen. */
export function appleDevice(): 'iPhone' | 'iPad' {
  return /iPhone|iPod/.test(navigator.userAgent ?? '') ? 'iPhone' : 'iPad';
}

/** An iPhone or iPad, on iOS 16.4 or later, showing Jonz in a browser rather than from its home screen. */
function canGoOnHomeScreen(): boolean {
  const agent = navigator.userAgent ?? '';
  const apple = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
  if (!apple || (navigator as { standalone?: boolean }).standalone === true) return false;
  // An iPad that says it's a Mac doesn't say its iOS: it's at least 13, and nearly always far newer.
  const [, major, minor] = /OS (\d+)_(\d+)/.exec(agent.replace('Mac OS', '')) ?? [];
  if (major === undefined) return true;
  const [firstMajor, firstMinor] = HOME_SCREEN_PUSH;
  return Number(major) > firstMajor || (Number(major) === firstMajor && Number(minor) >= firstMinor);
}

/** A VAPID key as the Push API wants it: URL-safe base64, unpadded, as bytes. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

async function current(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration(WORKER);
  return registration ? registration.pushManager.getSubscription() : null;
}

/** Whether this browser is subscribed now. */
export async function remindersOn(): Promise<boolean> {
  return (await current()) !== null;
}

/**
 * Ask the browser, subscribe, and save the subscription as yours. "blocked"
 * when the person (or the browser) said no; anything else that fails throws.
 */
export async function turnRemindersOn(_userId: string): Promise<'on' | 'blocked'> {
  if ((await Notification.requestPermission()) !== 'granted') return 'blocked';
  const registration = await navigator.serviceWorker.register(WORKER);
  await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(VAPID_PUBLIC_KEY),
  });
  const { keys } = subscription.toJSON();
  // A browser that subscribes again keeps its endpoint: add_push_device replaces its row rather than add one.
  await callV1('add_push_device', { endpoint: subscription.endpoint, p256dh: keys?.p256dh ?? '', auth: keys?.auth ?? '' });
  return 'on';
}

/** Forget this browser's subscription, here and in the database. */
export async function turnRemindersOff(): Promise<void> {
  const subscription = await current();
  if (!subscription) return;
  await callV1('remove_push_device', { endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}
