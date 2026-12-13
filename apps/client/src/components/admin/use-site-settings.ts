import type { SiteTopic } from '@app/core';
import { useQuery } from '@tanstack/react-query';

import { SITE_SETTINGS_KEY, siteSettings, topicsOf } from '@/api/site';
import { useWords } from '@/hooks/use-words';

/** The site's settings as saved, read once for every owner page that needs them. */
export function useSiteSettings() {
  return useQuery({ queryKey: SITE_SETTINGS_KEY, queryFn: siteSettings, staleTime: 60_000 });
}

/**
 * The site's topics, as Site settings names and orders them (the code's
 * own until they're read), with `also` added at the end when it isn't one
 * of them: an article's topic since taken out of the list.
 */
export function useSiteTopics(also?: string): SiteTopic[] {
  const words = useWords();
  const topics = topicsOf(useSiteSettings().data?.settings, words);
  return also && !topics.some((t) => t.slug === also) ? [...topics, { slug: also, name: also.replaceAll('-', ' ') }] : topics;
}
