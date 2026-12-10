import { foundChoices, type FoundAnswer } from '@app/core';

import { Select } from '@/components/select';
import { useWords } from '@/hooks/use-words';

/**
 * "How did you find Jonz?" on Start a house: optional, a Select that says
 * Choose one until something is picked (docs/specs/house-sources.md).
 */
export function FoundChoice({ value, onChange }: { value: FoundAnswer | ''; onChange: (answer: FoundAnswer | '') => void }) {
  const words = useWords();
  return (
    <Select<FoundAnswer | ''>
      label={words('door.newHouse.foundLabel')}
      hint={words('door.newHouse.foundHint')}
      placeholder={words('door.newHouse.foundPick')}
      options={foundChoices(words)}
      value={value}
      onChange={onChange}
      testID="house-found"
    />
  );
}
