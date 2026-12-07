import { useQuery } from '@tanstack/react-query';

import { claimRoom } from '@/api/johns';
import { claimRoomKey } from '@/hooks/keys';

/**
 * How many points you may still say you did of other people's Johns this
 * week (claim_room), read only when a John sheet offers it.
 */
export function useClaimRoom(houseId: string, enabled: boolean) {
  return useQuery({ queryKey: claimRoomKey(houseId), queryFn: () => claimRoom(houseId), enabled });
}
