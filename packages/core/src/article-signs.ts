/**
 * Each article's road-sign picture: what its sign carries in the list and
 * at its top, drawn like the figures on a road sign (Glyn's pick, 13
 * December 2026; docs/style/site.md). apps/site draws them. A chore chart's
 * sign shows one housemate for each it's for.
 */
import { isChartSize } from "./chore-charts";

/** Every picture an article's sign can carry. */
export const SIGN_PICTURES = ["scales", "checklist", "bins-out", "away", "sofa", "jar", "agreement", "compare", "calendar", "people"] as const;
export type SignPicture = (typeof SIGN_PICTURES)[number];

/** The articles' pictures, by address. A new article's picture goes here; until it does, its sign carries the J. */
const BY_SLUG: Record<string, SignPicture> = {
  "split-chores-fairly-with-housemates": "scales",
  "shared-house-cleaning-checklist": "checklist",
  "who-takes-the-bins-out": "bins-out",
  "chores-when-a-housemate-is-away": "away",
  "housemate-not-doing-chores": "sofa",
  "putting-money-on-chores": "jar",
  "housemate-agreement": "agreement",
  "jonz-vs-flatastic-sweepy-tody": "compare",
  "cleaning-rota-for-a-shared-house": "calendar",
};

/** An article's sign picture, and how many housemates it shows (one, but for a chore chart); null when it has none yet. */
export function articlePicture(slug: string): { picture: SignPicture; count: number } | null {
  const size = Number(/^chore-chart-for-(\d)-housemates$/.exec(slug)?.[1]);
  if (isChartSize(size)) return { picture: "people", count: size };
  const picture = BY_SLUG[slug];
  return picture ? { picture, count: 1 } : null;
}
