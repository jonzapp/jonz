import { budgetChoices, realPaces, type DealMode, type HouseRules } from '@app/core';
import { useMemo } from 'react';

import type { JohnList } from '@/api/settings';
import { useJohnList } from '@/hooks/use-john-list';
import { useWords } from '@/hooks/use-words';

/** Who shares each group's Johns, by the group's id. */
const sharers = (list: JohnList) => Object.fromEntries(list.groups.map((g) => [g.id, g.memberIds]));

/**
 * The budget sheet's choices for this house: what each budget does to its
 * own list, with the one that fits marked (core's budgetChoices, which runs
 * the list forward through the deal). Null until the list has been read.
 */
export function useBudgetChoices(houseId: string, memberIds: readonly string[], mode: DealMode) {
  const words = useWords();
  const list = useJohnList(houseId);
  const people = memberIds.join(',');
  return useMemo(() => {
    if (!list.data) return null;
    const groups = sharers(list.data);
    return budgetChoices(list.data.johns, people ? people.split(',') : [], groups, mode, words);
  }, [list.data, people, mode, words]);
}

/**
 * The Johns the house's effort brings round less often than they're set to,
 * by id, with how often they really come in weeks (core's realPaces): the
 * John list says it on their rows.
 */
export function useRealPaces(list: JohnList, memberIds: readonly string[], rules: Pick<HouseRules, 'dealMode' | 'dealBudget'>): ReadonlyMap<string, number> {
  const people = memberIds.join(',');
  const { dealMode: mode, dealBudget: budget } = rules;
  return useMemo(() => realPaces(list.johns, people ? people.split(',') : [], { groups: sharers(list), mode, budget }), [list, people, mode, budget]);
}
