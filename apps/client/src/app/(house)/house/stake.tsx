import { Redirect } from 'expo-router';

/**
 * Money by month went into the Track record on 7 Dec 2026 (one view): a
 * closed month's money is a row on its Month, opening that month's sheet.
 * An old link lands there.
 */
export default function StakeScreen() {
  return <Redirect href={{ pathname: '/week/record', params: { span: 'month' } }} />;
}
