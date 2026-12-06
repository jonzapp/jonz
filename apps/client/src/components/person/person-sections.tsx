import { awayLines, familyHides, moneyLines, monthOf, monthWord, owingLines, perkLines, recentRecord } from '@app/core';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import type { AwayView } from '@/api/away';
import type { Housemate } from '@/api/board';
import type { StakeRead } from '@/api/stake';
import type { TableSnapshot } from '@/api/table';
import { GroupItem } from '@/components/group';
import { PersonLines } from '@/components/person/person-lines';
import { RecordOutline } from '@/components/page-outlines';
import { ReadFailed } from '@/components/read-state';
import { Flow, type FlowItem } from '@/components/page-columns';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { Body } from '@/components/text';
import type { HouseView } from '@/hooks/use-house';
import { Waiting } from '@/components/waiting';
import { OutlineRows } from '@/components/outline';
import { RecordGrid } from '@/components/week/track-record';
import { useRecord } from '@/hooks/use-record';
import { useWords } from '@/hooks/use-words';

/** A section's rows while what they need is read (in outline), or why the read failed. */
function Pending({ query, label, unreadable, rows = 2 }: { query: UseQueryResult<unknown>; label: string; unreadable: string; rows?: number }) {
  if (query.isError) {
    return (
      <GroupItem>
        <ReadFailed message={unreadable} onRetry={() => void query.refetch()} />
      </GroupItem>
    );
  }
  return <Waiting ready={false} label={label} outline={<OutlineRows count={rows} lead="none" end />} />;
}

/** Their time away from today on, or a sentence saying there's none (as an empty group says it anywhere). */
function AwayLines({ away, personId }: { away: AwayView; personId: string }) {
  const words = useWords();
  const lines = awayLines(away.periods, personId, away.today, words);
  if (lines.length > 0) return <PersonLines lines={lines} />;
  return (
    <GroupItem>
      <Body>{words('people.person.noAway')}</Body>
    </GroupItem>
  );
}

/**
 * A housemate's page, from what House reads: their percent on time and a
 * bar a week, as on Standings (one list, 5 Dec), with the way to their whole
 * Track record; their streak and tokens, the month's money (forfeited, share, net), anything owed from
 * closed months (only when there is), and their time away; then `admin`,
 * what an admin can do about someone else. On a laptop the sections sit in
 * columns (`Flow`); on a phone, one under another in that order.
 */
export function PersonSections({
  userId,
  person,
  view,
  table,
  stake,
  away,
  admin,
}: {
  userId: string;
  person: Housemate;
  view: HouseView;
  table: UseQueryResult<TableSnapshot>;
  stake: UseQueryResult<StakeRead>;
  away: UseQueryResult<AwayView>;
  admin?: ReactNode;
}) {
  const words = useWords();
  const you = person.userId === userId;
  const { rules, members } = view.snapshot;
  const month = table.data?.month ?? stake.data?.month ?? monthOf(view.now, rules.timezone);
  const monthRow = table.data?.monthTable.find((r) => r.userId === person.userId);
  const owing = stake.data
    ? owingLines({
        transfers: stake.data.transfers,
        personId: person.userId,
        me: userId,
        members,
        currency: rules.currency,
        ledger: stake.data.ledger,
        closedMonths: stake.data.closedMonths,
      }, words)
    : [];

  // Their last weeks, as Standings has them. Where they stand against their fair share is Week's to say (5 Dec).
  const read = useRecord(view.snapshot.house.id);
  const record = read.data ? recentRecord({ ...read.data, memberIds: [person.userId], now: view.now, zone: rules.timezone }, words) : null;

  const items: FlowItem[] = [
    {
      key: 'record',
      weight: 3,
      node: (
        <Section label={you ? words('people.person.yourRecord') : words('people.person.record')} right={record?.range} testID="person-record">
          {record ? (
            <RecordGrid rows={record.rows} viewerId={userId} nameOf={() => person.name} />
          ) : (
            <Waiting ready={false} failed={read.isError} onRetry={() => void read.refetch()} outline={<RecordOutline />} />
          )}
          {/* Every week of theirs, as History's row opens everyone's. */}
          <Row
            title={words('house.history.record')}
            meta={words('people.person.trackRecordMeta')}
            href={{ pathname: '/week/record/[userId]', params: { userId: person.userId, span: 'year' } }}
            chevron
            testID="person-to-record"
          />
        </Section>
      ),
    },
    {
      key: 'perks',
      weight: 3,
      node: (
        <Section label={words('people.person.streakAndTokens')} testID="person-perks">
          <PersonLines lines={perkLines(person, words)} />
        </Section>
      ),
    },
  ];
  // A family has no Stake, so nothing about money (familyHides).
  if (!familyHides(view.snapshot.house.kind).stake) {
    items.push(
      {
        key: 'money',
        weight: 4,
        node: (
          <Section label={words('house.page.soFar', { month: monthWord(month, words) })} testID="person-money">
            {stake.data ? (
              <PersonLines
                lines={moneyLines({
                  projection: stake.data.projection.find((p) => p.userId === person.userId),
                  month: stake.data.month,
                  stakeMinor: rules.stakeMinor,
                  record: monthRow,
                  currency: rules.currency,
                }, words)}
              />
            ) : (
              <Pending query={stake} label={words('house.page.readingStake')} unreadable={words('house.page.stakeUnreadable')} />
            )}
          </Section>
        ),
      },
    );
  }
  if (owing.length) {
    items.push({
      key: 'settling',
      weight: owing.length + 1,
      node: (
        <Section label={words('people.person.settling')} testID="person-settling">
          <PersonLines lines={owing} testID="person-owing" />
        </Section>
      ),
    });
  }
  items.push({
    key: 'away',
    weight: 2,
    node: (
      <Section label={words('people.person.away')} testID="person-away">
        {away.data ? (
          <AwayLines away={away.data} personId={person.userId} />
        ) : (
          <Pending query={away} label={words('people.person.readingAway')} unreadable={words('people.person.awayUnreadable')} />
        )}
      </Section>
    ),
  });
  if (admin) items.push({ key: 'admin', weight: 5, node: admin });
  return <Flow items={items} testID="person-sections" />;
}
