import { recentRecord, standingExtras, type PocketView, type RecordMark } from '@app/core';
import type { UseQueryResult } from '@tanstack/react-query';
import { router } from 'expo-router';
import { InfoIcon, UserRoundPlusIcon, UserPlusIcon } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import type { StakeRead } from '@/api/stake';
import { GroupItem } from '@/components/group';
import { AddKidSheet } from '@/components/house-page/add-kid-sheet';
import { InviteSheet } from '@/components/house-page/invite-sheet';
import { RulesPopover } from '@/components/house-page/rules-popover';
import { RecordOutline } from '@/components/page-outlines';
import { Row, RowIcon } from '@/components/row';
import { Section } from '@/components/section';
import type { HouseView } from '@/hooks/use-house';
import { Body } from '@/components/text';
import { TourSpot } from '@/components/tour/tour-spot';
import { Waiting } from '@/components/waiting';
import { changedOther, RecordGrid, RecordKey } from '@/components/week/track-record';
import { useRecord } from '@/hooks/use-record';
import { useWords } from '@/hooks/use-words';

/** The key's colours, in the order they read. This week's outline is in its sentence. */
const KEY: readonly RecordMark[] = ['clean', 'late', 'missed', 'covered', 'letOff', 'skipped', 'away'];

/**
 * Standings, one list (5 Dec): each person's percent on time over the last
 * weeks and a bar a week (recentRecord), best first, so the order is the
 * place; before the first deal, just the line saying so. Under the bars, their counts, then their streak, skips and swap
 * ready, with the month's money at the end: the Stake's, or in a family the
 * pocket money each kid has earned (a family's list is the kids'). The key
 * is the grid's last line. A row opens that housemate's page. Then inviting
 * housemates (a sheet), a parent's Add a child for a kid who won't sign in,
 * and how it all works (a Popover; in a family, how pocket money works).
 */
export function TableSection({
  userId,
  view,
  stake,
  pocket,
}: {
  userId: string;
  view: HouseView;
  stake: UseQueryResult<StakeRead>;
  /** In a family: what each kid has earned, for the money at the end of their row. */
  pocket?: UseQueryResult<PocketView>;
}) {
  const words = useWords(view.snapshot.house.kind);
  const [sheet, setSheet] = useState<'invite' | 'kid' | null>(null);
  const { snapshot, now } = view;
  const family = snapshot.house.kind === 'family';
  const parent = snapshot.members.find((m) => m.userId === userId)?.role === 'admin';
  const read = useRecord(snapshot.house.id);
  // A family's Standings are the kids'.
  const scored = family ? snapshot.members.filter((m) => m.role !== 'admin') : snapshot.members;
  const record = read.data
    ? recentRecord({ ...read.data, memberIds: scored.map((m) => m.userId), now, zone: snapshot.rules.timezone }, words)
    : null;
  const extras = standingExtras({
    members: snapshot.members,
    projection: stake.data?.projection ?? null,
    earned: pocket?.data?.earned ?? null,
    family,
    currency: snapshot.rules.currency,
  }, words);
  // Before week 1 starts there's nothing to score, so no bars and no key.
  const dealt = !record || record.weeks.length > 0;
  const shown = record ? KEY.filter((mark) => record.rows.some((r) => r.cells.some((c) => c.mark === mark))) : [];
  // A paler bar, a week an admin changed (a reset), is named in the key when one shows; a let-off one has its own word.
  const changed = record ? record.rows.some((r) => r.cells.some(changedOther)) : false;
  // The money at the end of a row says what it is in the key, once.
  const money = record?.rows.some((r) => extras.get(r.userId)?.money != null)
    ? ` ${words(family ? 'house.table.key.pocket' : 'house.table.key.stake')}`
    : '';
  const nameOf = (id: string) => snapshot.members.find((m) => m.userId === id)?.name ?? words('week.record.someoneGone');

  return (
    <View>
      <TourSpot id="house.table">
        <Section label={words('house.page.table')} right={dealt ? record?.range : undefined} testID="house-table">
          {record && !dealt ? (
            // Nothing to score before the first deal: said once, with no rows or key (5 Dec).
            <GroupItem>
              <Body testID="table-nothing-yet">{record.range}</Body>
            </GroupItem>
          ) : record ? (
            <RecordGrid
              rows={record.rows}
              viewerId={userId}
              nameOf={nameOf}
              onOpen={(id) => router.push({ pathname: '/house/people/[userId]', params: { userId: id } })}
              extra={(id) => extras.get(id) ?? null}
              foot={<RecordKey about={`${words('week.record.intro')}${money}`} marks={shown} changed={changed} />}
            />
          ) : (
            <Waiting ready={false} failed={read.isError} onRetry={() => void read.refetch()} outline={<RecordOutline />} />
          )}
          {family && parent ? (
            <Row
              leading={<RowIcon icon={UserRoundPlusIcon} />}
              title={words('people.kids.add')}
              onPress={() => setSheet('kid')}
              chevron
              testID="add-a-child"
            />
          ) : null}
          {/* Who joins a family is its parents' to decide: a kid has no invite to send. */}
          {family && !parent ? null : (
            <Row
              leading={<RowIcon icon={UserPlusIcon} />}
              title={words('house.page.invite')}
              onPress={() => setSheet('invite')}
              chevron
              testID="invite"
            />
          )}
          <RulesPopover
            rules={snapshot.rules}
            awayMakeup={snapshot.house.awayMakeup}
            pocketCapMinor={family ? (snapshot.house.pocketCapMinor ?? 0) : undefined}
            opener={(open) => (
              <Row
                leading={<RowIcon icon={InfoIcon} />}
                title={family ? words('house.pocket.howItWorks') : words('house.page.rules')}
                // Whole on the narrowest phone, rather than cut at "How points and the…".
                titleLines={2}
                onPress={open}
                chevron
                testID="how-it-works"
              />
            )}
          />
        </Section>
      </TourSpot>
      <InviteSheet
        visible={sheet === 'invite'}
        onClose={() => setSheet(null)}
        code={snapshot.house.joinCode}
        houseName={snapshot.house.name}
        resetFor={parent ? snapshot.house.id : undefined}
      />
      {family && parent ? <AddKidSheet houseId={snapshot.house.id} visible={sheet === 'kid'} onClose={() => setSheet(null)} /> : null}
    </View>
  );
}
