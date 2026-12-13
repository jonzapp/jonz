import { callV1 } from './v1';

/** A month's picture as the API draws it: the PNG as a data URL, its file's name, what it shows in words, and its size. */
export interface MonthPictureFile {
  image: string;
  fileName: string;
  alt: string;
  width: number;
  height: number;
}

/**
 * The house's month as a picture for its group chat (docs/specs/month-picture.md):
 * Who did what, as the monthly report draws it, with no money. Free; refused
 * until the month's last week has ended.
 */
export async function loadMonthPicture(houseId: string, month: string): Promise<MonthPictureFile> {
  return callV1('month_picture', { houseId, month });
}
