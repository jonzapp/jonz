import { closeNotice, noticeToShow, type ClosedNotices, type Notice } from '@app/core';
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';

import { fetchNotices, lastNotices } from '@/api/notices';
import { changeSettings, currentSettings, useSettings } from '@/hooks/account-settings';
import { useNow } from '@/hooks/use-now';

const NONE_CLOSED: ClosedNotices = {};

/** Every five minutes, and when the app comes back to the front. */
const EVERY = 5 * 60_000;

/**
 * The one notice to show at the top of the app, or that Jonz can't be
 * reached. While the API doesn't answer, the notices last seen stay up.
 */
export function useNotices(): {
  notice: Notice | null;
  unreachable: boolean;
  close: (id: string) => void;
  retry: () => void;
} {
  const query = useQuery({
    queryKey: ['notices'],
    queryFn: fetchNotices,
    staleTime: EVERY,
    refetchInterval: EVERY,
    retry: 2,
  });
  const closed = useSettings().closedNotices ?? NONE_CLOSED;
  const now = useNow();
  const notices = query.data ?? lastNotices();
  const notice = noticeToShow(notices, closed, now);

  const close = useCallback(
    (id: string) => changeSettings({ closedNotices: closeNotice({ closed: currentSettings().closedNotices ?? NONE_CLOSED, id, notices, now: new Date() }) }),
    [notices],
  );
  const { refetch } = query;
  const retry = useCallback(() => void refetch(), [refetch]);

  return { notice, unreachable: query.isError, close, retry };
}
