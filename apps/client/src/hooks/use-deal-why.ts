import { useQuery } from '@tanstack/react-query';

import { loadDealWhy } from '@/api/record';
import { dealWhyKey } from '@/hooks/keys';

/**
 * Why the deal gave a John to whom it did (deal_why), read only when the
 * John sheet's Why? needs it: a John from an earlier week, which the Track
 * record reads without it.
 */
export function useDealWhy(houseId: string, assignmentId: string, enabled: boolean) {
  return useQuery({ queryKey: dealWhyKey(houseId, assignmentId), queryFn: () => loadDealWhy(assignmentId), enabled });
}
