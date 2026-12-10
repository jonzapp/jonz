import { nextSplitId, SPLIT_PEOPLE_MAX, SPLIT_PERSON_MAX, splitName, type SplitList, type SplitPerson } from '@app/core';
import { PlusIcon, XIcon } from 'lucide-react-native';
import { useState } from 'react';

import { GroupItem } from '@/components/group';
import { InputButton, InputGroup } from '@/components/input-group';
import { Section } from '@/components/section';
import { TextButton } from '@/components/text-button';
import { useWords } from '@/hooks/use-words';

/**
 * Who lives here, for the chore split: a name box each, together in the
 * section's group, with the box's own Remove at its end while there's
 * someone else, and "Add a person" beside the heading until the split is
 * full. A new box takes the cursor.
 */
export function SplitPeople({ list, onChange }: { list: SplitList; onChange: (people: SplitPerson[]) => void }) {
  const words = useWords();
  const [added, setAdded] = useState<string | null>(null);
  const people = list.people;

  function add() {
    const id = nextSplitId('p', people);
    setAdded(id);
    onChange([...people, { id, name: '' }]);
  }

  const rename = (id: string, name: string) => onChange(people.map((p) => (p.id === id ? { ...p, name } : p)));
  const remove = (id: string) => onChange(people.filter((p) => p.id !== id));

  return (
    <Section
      label={words('door.split.people')}
      right={
        people.length < SPLIT_PEOPLE_MAX ? (
          <TextButton label={words('door.split.addPerson')} icon={PlusIcon} onPress={add} align="end" testID="add-person" />
        ) : undefined
      }
      testID="split-people"
    >
      <GroupItem>
        {people.map((person, i) => (
          <InputGroup
            key={person.id}
            accessibilityLabel={words('door.split.personLabel', { n: i + 1 })}
            placeholder={words('door.split.personPlaceholder')}
            value={person.name}
            onChangeText={(name) => rename(person.id, name)}
            maxLength={SPLIT_PERSON_MAX}
            autoFocus={person.id === added}
            autoCapitalize="words"
            returnKeyType="done"
            testID={`person-${i + 1}`}
            end={
              people.length > 1 ? (
                <InputButton
                  icon={XIcon}
                  spoken={words('door.split.removePerson', { name: splitName(person, list, words) })}
                  onPress={() => remove(person.id)}
                  testID={`remove-person-${i + 1}`}
                />
              ) : undefined
            }
          />
        ))}
      </GroupItem>
    </Section>
  );
}
