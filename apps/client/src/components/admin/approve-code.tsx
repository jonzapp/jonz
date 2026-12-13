import { useQuery, useQueryClient } from '@tanstack/react-query';

import { ownerStatus } from '@/api/owner';
import { CodeAsk } from '@/components/admin/code-gate';
import { useWords } from '@/hooks/use-words';

/**
 * Whether approving this request still needs the owner's code: an admin
 * page change (`needs_owner_code`, from the owner's connected app) when this
 * session hasn't passed it. The database asks too (answer_api_approval).
 */
export function useNeedsOwnerCode(adminChange: boolean): boolean {
  const status = useQuery({ queryKey: ['owner-status'], queryFn: ownerStatus, staleTime: 60_000, enabled: adminChange });
  return adminChange && status.data?.mfa !== true;
}

/** The owner's code on the approve page, before Approve: once it passes, Approve shows. */
export function ApproveCode() {
  const words = useWords();
  const client = useQueryClient();
  return (
    <CodeAsk
      ask={words('people.approve.needsCode')}
      noAuthenticator={words('people.approve.noAuthenticator')}
      label={words('people.approve.checkCode')}
      onPassed={() => void client.invalidateQueries({ queryKey: ['owner-status'] })}
      testID="approve-code"
    />
  );
}
