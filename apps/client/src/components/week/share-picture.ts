import { Platform, Share } from 'react-native';

import type { MonthPictureFile } from '@/api/month-picture';

/**
 * Handing the month's picture on (docs/specs/month-picture.md): the
 * system share sheet with the picture as a file where the browser can
 * share files (phones, Safari, Chrome on Windows and ChromeOS); on iOS the
 * share sheet takes it as it is; and on the web, Save picture downloads it.
 * Android's share sheet takes words only without another module, so the
 * Android app isn't offered the picture yet (its store release waits).
 */

/** What the web build can do with a file: the browser's share sheet, where it has one. */
interface WebNavigator {
  canShare?: (data: { files: File[] }) => boolean;
  share?: (data: { files: File[]; title?: string }) => Promise<void>;
}

const webNavigator = () => (globalThis as { navigator?: WebNavigator }).navigator;

/** Whether this platform can have the picture at all: everywhere but the Android app. */
export const picturesHere = Platform.OS !== 'android';

/** The picture as a file the browser can share or save; null off the web. */
export function pictureFile(picture: MonthPictureFile): File | null {
  if (Platform.OS !== 'web' || typeof File === 'undefined') return null;
  const bytes = atob(picture.image.slice(picture.image.indexOf(',') + 1));
  const data = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) data[i] = bytes.charCodeAt(i);
  return new File([data], picture.fileName, { type: 'image/png' });
}

/** Whether Share picture can open a share sheet with the picture in it. */
export function canSharePicture(file: File | null): boolean {
  if (Platform.OS !== 'web') return picturesHere;
  const web = webNavigator();
  return !!file && typeof web?.share === 'function' && web.canShare?.({ files: [file] }) === true;
}

/** Opens the share sheet with the picture. Closing the sheet without sharing isn't a failure. */
export async function sharePicture(picture: MonthPictureFile, file: File | null, title: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (file) await webNavigator()?.share?.({ files: [file], title });
      return;
    }
    await Share.share({ url: picture.image, title });
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') return;
    throw e;
  }
}

/** Saves the picture to the computer's downloads, named by `fileName`: the web build only. */
export function savePicture(picture: MonthPictureFile): void {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc) return;
  const link = doc.createElement('a');
  link.href = picture.image;
  link.download = picture.fileName;
  doc.body.appendChild(link);
  link.click();
  link.remove();
}
