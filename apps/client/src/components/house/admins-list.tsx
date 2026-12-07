import { firstName, memberCan, roleCopy, type Words } from '@app/core';
import { ShieldCheckIcon } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Housemate } from '@/api/board';
import { setRole } from '@/api/settings';
import { Alert } from '@/components/alert';
import { Avatar } from '@/components/avatar';
import { ConfirmSheet } from '@/components/confirm-sheet';
import { Group, GroupItem } from '@/components/group';
import { Row, RowIcon } from '@/components/row';
import { ChoiceRow } from '@/components/setup/choice-row';
import { Meta } from '@/components/text';
import { TextButton } from '@/components/text-button';
import type { HouseView } from '@/hooks/use-house';
import { useMove } from '@/hooks/use-move';
import { useUndoOffer } from '@/hooks/use-undo-offer';
import { INSET, SECTION_GAP } from '@/theme';
import { useWords } from '@/hooks/use-words';

/**
 * Who looks after the house, on the Rules page beside the rules they can
 * change: one row each, and "Add an admin", which picks from the
 * housemates who aren't one. An admin can step another down with Remove at
 * once, as Make admin is at once, and either offers Undo in the toast; the
 * house always keeps one (the database checks), and the only admin leaves
 * from House by handing over. Housemates see the list without the buttons.
 */
export function AdminsList({ houseId, userId, view }: { houseId: string; userId: string; view: HouseView }) {
  const words = useWords();
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const { members } = view.snapshot;
  const admins = members.filter((m) => m.role === 'admin');
  const others = members.filter((m) => m.role !== 'admin');
  const amAdmin = memberCan(view.me, 'members:write');
  const say = useWords(view.snapshot.house.kind);
  const copy = roleCopy(say).admins;
  const role = useRoleChange(houseId, say);

  const chosen = others.find((m) => m.userId === pick) ?? null;
  return (
    <View style={styles.stack}>
      <Group testID="admins-list">
        {admins.map((m) => (
          <AdminRow
            key={m.userId}
            houseId={houseId}
            person={m}
            me={m.userId === userId}
            removable={amAdmin && admins.length > 1 && m.userId !== userId}
            say={say}
          />
        ))}
        {amAdmin ? (
          <Row
            leading={<RowIcon icon={ShieldCheckIcon} />}
            title={copy.add}
            meta={others.length === 0 ? copy.everyoneIs : undefined}
            disabled={others.length === 0}
            onPress={() => {
              setPick(null);
              setAdding(true);
            }}
            testID="add-admin"
          />
        ) : null}
        {role.problem && !adding ? (
          <GroupItem>
            <Alert message={role.problem} />
          </GroupItem>
        ) : null}
      </Group>
      <Meta style={styles.note}>{admins.length === 1 && amAdmin ? words('common.join.then', { first: copy.note, second: copy.onlyAdmin }) : copy.note}</Meta>
      <ConfirmSheet
        visible={adding}
        title={copy.add}
        body={copy.addBody}
        confirmLabel={chosen ? copy.make(firstName(chosen.name)) : null}
        icon={ShieldCheckIcon}
        tone="primary"
        busy={role.pending}
        busyLabel={words('common.busy.saving')}
        problem={role.problem}
        onConfirm={() =>
          void role.change(chosen!, 'admin').then((done) => {
            if (done) setAdding(false);
          })
        }
        onClose={() => setAdding(false)}
        testID="add-admin-sheet"
      >
        <Group>
          {others.map((m) => (
            <ChoiceRow
              key={m.userId}
              role="radio"
              label={m.name}
              leading={<Avatar name={m.name} userId={m.userId} />}
              checked={pick === m.userId}
              onPress={() => setPick(m.userId)}
              testID="admin-pick"
            />
          ))}
        </Group>
      </ConfirmSheet>
    </View>
  );
}

/**
 * One admin, and for another admin Remove, which steps them down at once.
 * The row has a move of its own, so Remove waits on its row alone
 * (states.md, "Waiting": one row's tap never greys another), and a refusal
 * shows under the row it was made on.
 */
function AdminRow({ houseId, person, me, removable, say }: { houseId: string; person: Housemate; me: boolean; removable: boolean; say: Words }) {
  const copy = roleCopy(say).admins;
  const remove = useRoleChange(houseId, say);
  return (
    <>
      <Row
        leading={<Avatar name={person.name} me={me} />}
        title={me ? copy.you(person.name) : person.name}
        trailing={
          removable ? (
            <TextButton
              label={copy.remove}
              accessibilityLabel={copy.removeLabel(firstName(person.name))}
              disabled={remove.pending}
              onPress={() => void remove.change(person, 'member')}
              testID="remove-admin"
            />
          ) : undefined
        }
        testID="admin-row"
      />
      {remove.problem ? (
        <GroupItem>
          <Alert message={remove.problem} />
        </GroupItem>
      ) : null}
    </>
  );
}

/** Making someone an admin or a housemate again through its own move, then offering Undo in the toast. */
function useRoleChange(houseId: string, say: Words) {
  const move = useMove(houseId);
  const offer = useUndoOffer(houseId);
  const change = (person: Housemate, to: 'admin' | 'member') => {
    const name = firstName(person.name);
    return move.run(() => setRole(houseId, person.userId, to)).then((done) => {
      if (done) offer(say(to === 'admin' ? 'wall.history.madeAdmin' : 'wall.history.madeMember', { name }), 'role', person.userId);
      return done;
    });
  };
  return { pending: move.pending, problem: move.problem, change };
}

const styles = StyleSheet.create({
  stack: { gap: SECTION_GAP / 2 },
  note: { paddingHorizontal: INSET },
});
