import { readSpan } from '@app/core';
import { Redirect, useLocalSearchParams } from 'expo-router';

/**
 * A person's own record page went into the Track record on 7 Dec 2026
 * (one view): an old link lands there with that person picked, for the
 * same span and when.
 */
export default function RecordPersonScreen() {
  const { userId, span, at } = useLocalSearchParams<{ userId: string; span?: string; at?: string }>();
  return <Redirect href={{ pathname: '/week/record', params: { span: readSpan(span), who: userId, ...(at ? { at } : {}) } }} />;
}
