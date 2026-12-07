import { coverOpensAt, crewForm, crewNow, crewPicked, firstName, jobPlaces, pointsLabel, sameCrew, shareLabel, type BoardItem, type CrewEdit, type CrewForm } from '@app/core';
import { CheckIcon, PlusIcon, UsersIcon } from 'lucide-react-native';
import { useState } from 'react';

import { changeCrew } from '@/api/johns';
import { Alert } from '@/components/alert';
import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { GroupItem } from '@/components/group';
import { ResetPanel } from '@/components/reset-sheet';
import { Row, RowIcon } from '@/components/row';
import { Section } from '@/components/section';
import { ChoiceRow } from '@/components/setup/choice-row';
import { Body, Meta } from '@/components/text';
import { useMove } from '@/hooks/use-move';
import { useUndoOffer } from '@/hooks/use-undo-offer';
import { useWords } from '@/hooks/use-words';

import type { JohnSheetContext } from './body';
import { SheetLines, SheetSection } from './parts';

/**
 * "Who did it?" again, in place of the sheet's content, on a John already
 * ticked (claims.md, "Changing who did it"): the roll call's own list as it
 * stands, with whatever this person may change (core's crewForm). When it
 * was done stays as it is. Whoever did it, or a helper, saves it; anyone
 * else says "I helped"; an admin sees the house's numbers first, under the
 * list, and the hazard button, as Fix the result does. Each counts once
 * pressed, and its post on the Wall keeps Undo.
 */
export function CrewChange({ item, context, edit, onClose }: { item: BoardItem; context: JohnSheetContext; edit: CrewEdit; onClose: () => void }) {
  const words = useWords();
  const places = jobPlaces(item, context.board.items);
  const [form] = useState(() => crewForm(item, edit, { viewerId: context.userId, members: context.members.map((m) => m.userId), places }));
  const [ticked, setTicked] = useState<string[]>(form.start);
  const crew = crewPicked(form, ticked);
  // Saying you helped starts with you ticked: what counts is whether it differs from who did it now.
  const changed = !sameCrew(crew, crewNow(item));
  const total = item.crew?.total ?? item.points;
  const doer = form.start[0];
  const sub =
    edit === 'join'
      ? words('john.crew.didYouHelp', { name: firstName(context.nameOf(doer)), total: pointsLabel(total, words) })
      : words('john.crew.keepsTime', { total: pointsLabel(total, words) });
  return (
    <>
      <SheetLines>
        <Body testID="crew-change-sub">{sub}</Body>
      </SheetLines>
      <SheetSection>
        <Section label={words('john.crew.title')} testID="crew-change">
          <CrewRows item={item} context={context} form={form} edit={edit} ticked={ticked} setTicked={setTicked} />
          <GroupItem>
            <Meta testID="crew-change-split">
              {crew.length
                ? words('common.join.comma', {
                    first: words('john.crew.split', { total: pointsLabel(total, words), people: crew.length }),
                    second: words('john.crew.splitEach', { each: shareLabel(total / crew.length, words) }),
                  })
                : words('john.crew.nobody')}
            </Meta>
          </GroupItem>
        </Section>
      </SheetSection>
      <SheetLines>
        {edit === 'admin' ? (
          <AdminSave item={item} context={context} crew={crew} changed={crew.length > 0 && changed} onClose={onClose} />
        ) : (
          <MemberSave item={item} context={context} crew={crew} changed={changed} join={edit === 'join'} onClose={onClose} />
        )}
      </SheetLines>
    </>
  );
}

/** Everyone the list shows, each ticked or not, then whoever was added, and "Add someone who helped" where it's offered. */
function CrewRows({
  item,
  context,
  form,
  edit,
  ticked,
  setTicked,
}: {
  item: BoardItem;
  context: JohnSheetContext;
  form: CrewForm;
  edit: CrewEdit;
  ticked: string[];
  setTicked: (change: (was: string[]) => string[]) => void;
}) {
  const words = useWords();
  const [adding, setAdding] = useState(false);
  const crew = crewPicked(form, ticked);
  const places = jobPlaces(item, context.board.items).map((p) => p.userId);
  const others = context.members.filter((m) => !crew.includes(m.userId) && !form.shown.includes(m.userId) && !places.includes(m.userId));
  const name = (id: string) => (id === context.userId ? words('john.sheet.you') : context.nameOf(id));
  // Its holder off a John done by one: before its cover opened that's a claim, and they aren't blamed; after, a cover, and it's their miss.
  const claim = item.doneAt !== null && item.doneAt < coverOpensAt(item.dueAt, context.rules.coverGraceHours, item.closesAt);
  const meta = (id: string) => {
    if (crew.includes(id)) return id === crew[0] ? (id === context.userId ? words('john.crew.youDidIt') : words('john.crew.doer')) : words('john.crew.helped');
    if (edit === 'admin' && id === item.userId && places.length <= 1) {
      return claim ? words('john.crew.notBlamed') : words('john.crew.leftOff', { name: firstName(context.nameOf(id)) });
    }
    return undefined;
  };
  const toggle = (id: string) => setTicked((was) => (was.includes(id) ? was.filter((x) => x !== id) : [...was, id]));
  const added = crew.filter((id) => !form.shown.includes(id));
  return (
    <>
      {[...form.shown, ...added].map((id) => (
        <ChoiceRow
          key={id}
          role="checkbox"
          leading={<Avatar name={context.nameOf(id)} me={id === context.userId} />}
          label={name(id)}
          meta={meta(id)}
          checked={ticked.includes(id)}
          disabled={form.locked.includes(id)}
          onPress={() => toggle(id)}
          testID="crew-change-person"
        />
      ))}
      {!form.adds ? null : adding ? (
        others.length > 0 ? (
          <>
            <GroupItem>
              <Meta>{words('john.crew.pickHelper')}</Meta>
            </GroupItem>
            {others.map((m) => (
              <Row
                key={m.userId}
                leading={<Avatar name={m.name} />}
                title={m.name}
                onPress={() => {
                  setTicked((was) => [...was, m.userId]);
                  setAdding(false);
                }}
                accessibilityLabel={m.name}
                testID="crew-change-pick"
              />
            ))}
          </>
        ) : (
          <GroupItem>
            <Meta>{words('john.crew.noMoreHelpers')}</Meta>
          </GroupItem>
        )
      ) : (
        <Row leading={<RowIcon icon={PlusIcon} />} title={words('john.crew.addHelper')} onPress={() => setAdding(true)} testID="crew-change-add" />
      )}
    </>
  );
}

/** Save, or "I helped": counts at once, and the toast offers Undo. */
function MemberSave({ item, context, crew, changed, join, onClose }: { item: BoardItem; context: JohnSheetContext; crew: string[]; changed: boolean; join: boolean; onClose: () => void }) {
  const words = useWords();
  const move = useMove(context.houseId);
  const offer = useUndoOffer(context.houseId);
  async function save() {
    const done = await move.run(() => changeCrew(item.crew?.tickedFrom ?? item.id, crew));
    if (!done) return;
    onClose();
    offer(words('john.crew.changed', { john: item.name }), 'crew', item.crew?.tickedFrom ?? item.id);
  }
  return (
    <>
      <ButtonRow>
        <Button
          icon={join ? PlusIcon : CheckIcon}
          label={join ? words('john.crew.iHelped') : words('john.crew.save')}
          busy={move.pending}
          busyLabel={words('common.busy.saving')}
          disabled={!changed}
          onPress={() => void save()}
          testID="crew-change-save"
        />
        <Button variant="ghost" label={words('common.shell.cancel')} onPress={onClose} testID="crew-change-cancel" />
      </ButtonRow>
      {move.problem ? <Alert message={move.problem} /> : null}
    </>
  );
}

/** An admin's: once the list differs, the reset's numbers (balances, and money if any moves), who's told and the hazard button. */
function AdminSave({ item, context, crew, changed, onClose }: { item: BoardItem; context: JohnSheetContext; crew: string[]; changed: boolean; onClose: () => void }) {
  const words = useWords();
  if (!changed) {
    return (
      <ButtonRow>
        <Button variant="outline" label={words('common.shell.cancel')} onPress={onClose} testID="crew-change-cancel" />
      </ButtonRow>
    );
  }
  return (
    <ResetPanel
      plain
      ask={{ houseId: context.houseId, kind: 'crew', assignment: item.crew?.tickedFrom ?? item.id, crew }}
      userId={context.userId}
      words={{ person: context.nameOf(item.userId), john: item.name }}
      onClose={onClose}
      testID="crew-change-reset"
    />
  );
}

/** "Change who did it" beside Undo on yours, or "I helped" beside Dispute on a housemate's. */
export function CrewChangeButton({ edit, onPress }: { edit: Exclude<CrewEdit, 'admin'>; onPress: () => void }) {
  const words = useWords();
  return edit === 'join' ? (
    <Button variant="outline" icon={PlusIcon} label={words('john.crew.iHelped')} onPress={onPress} testID="crew-change-open" />
  ) : (
    <Button variant="outline" icon={UsersIcon} label={words('john.crew.change')} onPress={onPress} testID="crew-change-open" />
  );
}

/** An admin's second row under Admin, below Fix the result. */
export function CrewChangeRow({ onPress }: { onPress: () => void }) {
  const words = useWords();
  return <Row leading={<RowIcon icon={UsersIcon} />} title={words('john.crew.change')} meta={words('john.crew.changeMeta')} chevron onPress={onPress} testID="crew-change-admin" />;
}
