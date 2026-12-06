import { weekPersonMeta, weekWho, type BoardItem, type WeekPerson } from '@app/core';

import { Avatar } from '@/components/avatar';
import { GroupItem } from '@/components/group';
import { DoneFold, JohnRow, type JohnRowContext } from '@/components/john-row';
import { Section } from '@/components/section';
import { Body } from '@/components/text';
import { useWords } from '@/hooks/use-words';

/**
 * One person's week, as a Section: a header with their 24pt avatar, their
 * name ("You" for you) and how many are done and their points on the right,
 * all on one line; then their Johns as rows, with the finished ones folded
 * under "Done (n)", and how many of those were late, in hazard.
 */
export function PersonSection({
  person,
  context,
  points,
}: {
  person: WeekPerson<BoardItem>;
  context: JohnRowContext;
  /** Their points this week, as the Table counts them. */
  points: number;
}) {
  const words = useWords();
  const mine = person.userId === context.userId;
  const name = context.nameOf(person.userId) ?? words('common.shell.formerHousemate');
  const counts = weekPersonMeta({ done: person.done, total: person.total, points }, words);
  return (
    <Section
      label={weekWho(person.userId, context.userId, context.nameOf, words)}
      leading={<Avatar name={name} userId={person.userId} me={mine} size={24} />}
      // Only the name and the counts, on one line: swap ready, on call and time away each have their own home
      // (Today, House's Standings, Time away), so they aren't said again here.
      right={counts}
      testID={`person-${person.userId}`}
    >
      {person.rows.map((item) => (
        <JohnRow key={item.id} item={item} context={context} testID="week-row" />
      ))}
      <DoneFold items={person.folded}>
        {person.folded.map((item) => (
          <JohnRow key={item.id} item={item} context={context} testID="week-row" />
        ))}
      </DoneFold>
      {person.total === 0 ? (
        <GroupItem>
          <Body>{words('week.summary.nothing')}</Body>
        </GroupItem>
      ) : null}
    </Section>
  );
}
