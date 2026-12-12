import { PICTURE_MOST, pictureName, readSiteSettings, siteTopics, type ListAsk, type OwnerPictureRow, type SiteSettings, type SiteTopic, type Words } from '@app/core';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { ApiRequestError, apiWords } from './base';
import { putFile } from './files';
import { callV1 } from './v1';

// The owner's Pictures and Site settings pages (docs/specs/owner-admin.md,
// "Site"), on /v1: the site's pictures a page at a time, uploading,
// changing and deleting one, and the site's settings read and saved. Each
// is checked as the owner with their code; only the owner (not support)
// may write.

/** Where the site's pictures sit in the cache. */
export const PICTURES_KEY = ['owner-pictures'] as const;

/** Where the site's settings sit in the cache. */
export const SITE_SETTINGS_KEY = ['owner-site-settings'] as const;

/** The pictures list's search box, as the database takes it. */
export interface PictureFilter {
  q: string;
  used: 'yes' | 'no' | null;
}

/** The search box's words and picks, as a filter. */
export function pictureFilter(ask: ListAsk): PictureFilter {
  const used = ask.picks.used;
  return { q: ask.q, used: used === 'yes' || used === 'no' ? used : null };
}

/** Where the next page starts: what /v1 answered with the last one. */
export type PictureCursor = string;

const PAGE = 50;

/** A page of the site's pictures, the last changed first. */
export async function picturesPage(after: PictureCursor | null, filter: PictureFilter): Promise<{ items: OwnerPictureRow[]; more: boolean; next: PictureCursor | null }> {
  const page = await callV1('owner_pictures_page', { ...filter, limit: PAGE, startingAfter: after ?? undefined });
  return { items: page.data as OwnerPictureRow[], more: page.hasMore, next: page.startingAfter };
}

/** How many pictures match. */
export function picturesCount(filter: PictureFilter): Promise<number> {
  return callV1('owner_pictures_count', { ...filter });
}

/** A picture picked from the library, shrunk and ready to upload. */
export interface PickedPicture {
  uri: string;
  type: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
  name: string;
}

/** How each kind of file is kept: a PNG (a screenshot's sharp lines) and a WebP stay as they are, anything else is a JPEG. */
const KEEP = {
  'image/png': SaveFormat.PNG,
  'image/webp': SaveFormat.WEBP,
  'image/jpeg': SaveFormat.JPEG,
} as const;

/**
 * Pictures from the library, each shrunk to PICTURE_MOST.edge on its
 * longest side; none when the owner backed out. Throws a sentence when the
 * app may not use their photos.
 */
export async function pickPictures(words: Words): Promise<PickedPicture[]> {
  if (Platform.OS !== 'web') {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) throw new Error(words('admin.pictures.noPhotos'));
  }
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true });
  if (result.canceled) return [];
  const picked: PickedPicture[] = [];
  for (const asset of result.assets) {
    const type = asset.mimeType === 'image/png' || asset.mimeType === 'image/webp' ? asset.mimeType : 'image/jpeg';
    const context = ImageManipulator.manipulate(asset.uri);
    const longest = Math.max(asset.width, asset.height);
    if (longest > PICTURE_MOST.edge) {
      const scale = PICTURE_MOST.edge / longest;
      context.resize({ width: Math.round(asset.width * scale), height: Math.round(asset.height * scale) });
    }
    const image = await context.renderAsync();
    const saved = await image.saveAsync({ format: KEEP[type], compress: type === 'image/png' ? 1 : 0.85 });
    picked.push({ uri: saved.uri, type, width: saved.width, height: saved.height, name: pictureName(asset.fileName ?? '') });
  }
  return picked;
}

/** Puts a picked picture's file in the site's bucket; answers its path, for savePicture. */
async function uploadPicture(picked: PickedPicture): Promise<string> {
  const bytes = await (await fetch(picked.uri)).arrayBuffer();
  if (bytes.byteLength > PICTURE_MOST.bytes) throw new ApiRequestError(apiWords()('errors.api.pictureTooBig'), 413);
  const { path, upload } = await callV1('site_picture_upload', { type: picked.type });
  await putFile(upload, bytes, picked.type);
  return path;
}

/** A new picture, uploaded and kept under its file's name; answers its id. */
export async function addPicture(picked: PickedPicture): Promise<string> {
  const path = await uploadPicture(picked);
  const { id } = await callV1('save_site_picture', { pictureId: null, path, name: picked.name, alt: '', width: picked.width, height: picked.height });
  return id;
}

/** What the owner can change about a picture: its name, what it shows, and (Replace) its file. */
export interface PictureChange {
  name: string;
  alt: string;
  file: PickedPicture | null;
}

/** Saves a picture's name and what it shows, and a new file when Replace picked one (the old file goes). */
export async function savePicture(picture: OwnerPictureRow, change: PictureChange): Promise<void> {
  const path = change.file ? await uploadPicture(change.file) : picture.path;
  const size = change.file ?? picture;
  await callV1('save_site_picture', { pictureId: picture.id, path, name: change.name.trim(), alt: change.alt.trim(), width: size.width, height: size.height });
}

/** Deletes a picture nothing shows, and its file. */
export async function deletePicture(id: string): Promise<void> {
  await callV1('delete_site_picture', { pictureId: id });
}

/** The site's settings as saved (each that doesn't read right left out), and when they last changed. */
export async function siteSettings(): Promise<{ settings: SiteSettings; updatedAt: string | null }> {
  const saved = await callV1('owner_site_settings', {});
  return { settings: readSiteSettings(saved?.settings), updatedAt: saved?.updatedAt ?? null };
}

/** Saves the site's settings, all of them at once. */
export async function saveSiteSettings(settings: SiteSettings): Promise<void> {
  await callV1('save_site_settings', { settings });
}

/** The site's topics, as the settings name and order them, for the article list's filter and the editor's Topic. */
export function topicsOf(settings: SiteSettings | undefined, words: Words): SiteTopic[] {
  return siteTopics(settings ?? {}, words);
}
