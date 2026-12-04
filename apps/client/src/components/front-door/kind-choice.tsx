import { HOUSE_KINDS, type HouseKind } from '@app/core';

import { ChoiceCards } from '@/components/choice-cards';
import { useWords } from '@/hooks/use-words';

/**
 * "Who lives here?" on Start a house: two cards, Housemates and Family,
 * each a radio with a line on what it means (`ChoiceCards`).
 */
export function KindChoice({ value, onChange }: { value: HouseKind; onChange: (kind: HouseKind) => void }) {
  const words = useWords();
  return (
    <ChoiceCards
      options={HOUSE_KINDS.map((kind) => ({
        value: kind,
        title: words(`house.family.kinds.${kind}` as const),
        body: words(`house.family.kindBody.${kind}` as const),
        testID: `house-kind-${kind}`,
      }))}
      value={value}
      onChange={onChange}
      label={words('house.family.whoLivesHere')}
      testID="house-kind"
    />
  );
}
