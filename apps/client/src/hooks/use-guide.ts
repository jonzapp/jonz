import { useQuery } from '@tanstack/react-query';

import { readGuide } from '@/api/guide';
import { guideKey } from '@/hooks/keys';
import { useLanguage } from '@/hooks/use-words';

/** How long the guide is kept before it's read again: an edit on the admin pages shows within it. */
const FRESH = 5 * 60_000;

/** The guide's pages in the language you read Jonz in, as written (the pages table). */
export function useGuide() {
  const { language } = useLanguage();
  return useQuery({ queryKey: guideKey(language), queryFn: () => readGuide(language), staleTime: FRESH });
}
