import { nextSplitId, pointsLabel, quietestDay, SPLIT_CHORES_MAX, SPLIT_EVERY, SPLIT_NAME_MAX, SPLIT_POINTS_MAX, type SplitChore, type Words } from '@app/core';
import { PlusIcon, Trash2Icon } from 'lucide-react-native';
import { useState } from 'react';

import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { Field } from '@/components/field';
import { Group, GroupItem } from '@/components/group';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { Select } from '@/components/select';
import { Sheet } from '@/components/sheet';
import { TextButton } from '@/components/text-button';
import { useWords } from '@/hooks/use-words';

const effort = (words: Words) => Array.from({ length: SPLIT_POINTS_MAX }, (_, i) => ({ value: i + 1, label: pointsLabel(i + 1, words) }));
const often = (words: Words) => SPLIT_EVERY.map((weeks) => ({ value: weeks, label: words('house.johns.every', { weeks }) }));

/**
 * The chores, for the chore split: a row each with how often it comes round
 * and its points, as the John list shows a John. A row opens its sheet to
 * change or remove it; "Add a chore" beside the heading opens the same sheet
 * empty, until the split is full.
 */
export function SplitChores({ chores, onChange }: { chores: SplitChore[]; onChange: (chores: SplitChore[]) => void }) {
  const words = useWords();
  const [editing, setEditing] = useState<{ chore: SplitChore; isNew: boolean } | null>(null);

  function add() {
    setEditing({ chore: { id: nextSplitId('c', chores), name: '', points: 2, everyWeeks: 1, dueWeekday: quietestDay(chores), preset: null }, isNew: true });
  }

  function keep(chore: SplitChore) {
    onChange(editing?.isNew ? [...chores, chore] : chores.map((c) => (c.id === chore.id ? chore : c)));
    setEditing(null);
  }

  function remove(id: string) {
    onChange(chores.filter((c) => c.id !== id));
    setEditing(null);
  }

  return (
    <>
      <Section
        label={words('door.split.chores')}
        right={
          chores.length < SPLIT_CHORES_MAX ? (
            <TextButton label={words('door.split.addChore')} icon={PlusIcon} onPress={add} align="end" testID="add-chore" />
          ) : undefined
        }
        testID="split-chores"
      >
        {chores.map((chore) => (
          <Row
            key={chore.id}
            title={chore.name}
            meta={words('house.johns.every', { weeks: chore.everyWeeks })}
            trailing={pointsLabel(chore.points, words)}
            onPress={() => setEditing({ chore, isNew: false })}
            testID={`chore-${chore.id}`}
          />
        ))}
      </Section>
      <Sheet
        visible={editing !== null}
        title={editing?.isNew ? words('door.split.addChore') : words('house.johns.edit', { name: editing?.chore.name ?? '' })}
        description={words('house.johns.hint')}
        flush
        onClose={() => setEditing(null)}
        testID="chore-sheet"
      >
        {editing ? <ChoreForm key={editing.chore.id} initial={editing.chore} isNew={editing.isNew} onKeep={keep} onRemove={() => remove(editing.chore.id)} /> : null}
      </Sheet>
    </>
  );
}

/**
 * One chore's name, effort and how often, kept with Done (Add chore for a
 * new one), which says so rather than keeping a chore with no name.
 */
function ChoreForm({ initial, isNew, onKeep, onRemove }: { initial: SplitChore; isNew: boolean; onKeep: (chore: SplitChore) => void; onRemove: () => void }) {
  const words = useWords();
  const [chore, setChore] = useState(initial);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const set = (patch: Partial<SplitChore>) => setChore((was) => ({ ...was, ...patch }));

  function done() {
    const name = chore.name.trim();
    if (!name) {
      setProblem(words('door.split.nameFirst'));
      return;
    }
    onKeep({ ...chore, name });
  }

  return (
    <>
      <Group>
        <GroupItem>
          <Field
            label={words('house.johns.name')}
            placeholder={words('house.johns.namePlaceholder')}
            value={chore.name}
            onChangeText={(name) => {
              set({ name });
              setProblem(undefined);
            }}
            onSubmitEditing={done}
            problem={problem}
            maxLength={SPLIT_NAME_MAX}
            autoFocus={isNew}
            returnKeyType="done"
            testID="chore-name"
          />
        </GroupItem>
        <GroupItem>
          <Select label={words('house.johns.effort')} options={effort(words)} value={chore.points} onChange={(points) => set({ points })} testID="chore-effort" />
        </GroupItem>
        <GroupItem>
          <Select label={words('house.johns.often')} options={often(words)} value={chore.everyWeeks} onChange={(everyWeeks) => set({ everyWeeks })} testID="chore-often" />
        </GroupItem>
      </Group>
      <ButtonRow stacked>
        <Button label={isNew ? words('door.split.add') : words('door.split.done')} onPress={done} testID="keep-chore" />
        {isNew ? null : <Button variant="hazard" icon={Trash2Icon} label={words('house.johns.remove')} onPress={onRemove} testID="remove-chore" />}
      </ButtonRow>
    </>
  );
}
