import {
  type Words,
  listTime,
  NOTICE_FACETS,
  NOTICE_WHEN,
  noticeLine,
  noticesFor,
  noticeState,
  noticeToShow,
  noticeWindow,
  type Notice,
  type NoticeKind,
  type NoticeState,
} from '@app/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MegaphoneIcon, PlusIcon } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { endNotice, liveNotices, noticeFilter, noticesCount, noticesPage, saveNotice, type NoticeCursor, type SavedNotice } from '@/api/owner';
import { ownerZone } from '@/components/admin/audit-entry';
import { BusyListView, useBusyList, type BusyList } from '@/components/admin/busy-list';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { TableRow, type TableColumn } from '@/components/table';
import { NoticeEditor } from '@/components/admin/notice-editor';
import { NoticePreview } from '@/components/notice-banner';
import { Row } from '@/components/row';
import { Columns, Screen, useColumns } from '@/components/screen';
import { Section } from '@/components/section';
import { Sheet } from '@/components/sheet';
import { Chip } from '@/components/status-mark';
import { Lead, Meta } from '@/components/text';
import { TitleBar } from '@/components/title-bar';
import { useToast } from '@/components/toast';
import { useNow } from '@/hooks/use-now';
import { useOwnerMay } from '@/components/admin/use-owner-may';
import { INSET, SPACE } from '@/theme';
import { AdminSwitch } from '@/components/admin/admin-shell';
import { useWords } from '@/hooks/use-words';

/** Holds a line's height where there's nothing to say; not words. */
const BLANK = ' ';

const KIND_LABEL: Record<NoticeKind, string> = { status: 'Status', offer: 'Offer', news: 'News' };
const STATE_LABEL: Record<NoticeState, string> = { live: 'Showing', scheduled: 'Starting later', ended: 'Ended' };

/** Every notice's columns on a laptop: its title, kind, where it shows, whether it's on, and when it starts. */
const NOTICE_TABLE = (words: Words): readonly TableColumn[] => [
  { key: 'title', label: words('admin.notices.title'), flex: 1 },
  { key: 'kind', label: words('admin.notices.kind'), width: 96 },
  { key: 'on', label: words('admin.notices.showsOn'), width: 96 },
  { key: 'state', label: words('admin.notices.state'), width: 128 },
  { key: 'starts', label: words('admin.notices.starts'), width: 144 },
];

/** What's being edited: a notice, a new one, or nothing (on a laptop, a new one too). */
type Chosen = Notice | { start: NoticeKind } | null;
const isNew = (chosen: Chosen): chosen is { start: NoticeKind } => chosen !== null && 'start' in chosen;

/**
 * The owner's notices, laid out as Messages and Promotions are: New notice
 * over everything, then what people see now, exactly as they see it, then
 * every notice as a busy list, newest start first: the one search box finds
 * words in a title or body, and filters by kind, whether it's showing,
 * starting later or over, and when it started. A new notice starts as
 * Something's wrong, with the outage words to start from, and its kind is
 * the editor's first choice. The editor sits in the side panel on a laptop
 * and rises as a sheet on a phone.
 */
export default function NoticesPage() {
  const [chosen, setChosen] = useState<Chosen>(null);
  const busy = useBusyList({
    key: ['owner-notices'],
    facets: NOTICE_FACETS,
    when: NOTICE_WHEN,
    rows: (cursor: NoticeCursor | null, ask) =>
      noticesPage(cursor, noticeFilter(ask)).then((page) => ({ items: page.notices, more: page.more, next: page.next })),
    count: (ask) => noticesCount(noticeFilter(ask)),
  });
  return (
    <Screen spreads bar={<TitleBar title="Notices" />} onNearEnd={busy.onNearEnd} testID="admin-notices">
      <AdminSwitch page="notices" />
      <Notices busy={busy} chosen={chosen} choose={setChosen} />
    </Screen>
  );
}

function Notices({ busy, chosen, choose }: { busy: BusyList<Notice>; chosen: Chosen; choose: (next: Chosen) => void }) {
  const words = useWords();
  const two = useColumns();
  // Someone whose app role can't write notices (support) sees the list, with nothing to open.
  const may = useOwnerMay('notices:write');
  const toast = useToast();
  const queryClient = useQueryClient();
  const done = (message: string, copied: boolean) => {
    toast.show(copied ? message : words('admin.shell.copyFailed'));
    void queryClient.invalidateQueries({ queryKey: ['owner-notices'] });
    void queryClient.invalidateQueries({ queryKey: ['notices'] });
    choose(null);
  };
  const save = useMutation({
    mutationFn: (notice: SavedNotice) => saveNotice(notice),
    onSuccess: ({ copied }) => done(words('admin.shell.saved'), copied),
    onError: (error) => toast.show(error.message),
  });
  const end = useMutation({
    mutationFn: (id: string) => endNotice(id),
    onSuccess: ({ copied }) => done(words('admin.shell.ended'), copied),
    onError: (error) => toast.show(error.message),
  });

  const editing = chosen === null || isNew(chosen) ? null : chosen;
  const kind = isNew(chosen) ? chosen.start : 'status';
  const editor = (
    <NoticeEditor
      // A fresh form for each notice chosen.
      key={editing?.id ?? `new-${kind}`}
      notice={editing}
      kind={kind}
      waiting={save.isPending ? 'save' : end.isPending ? 'end' : null}
      onSave={(notice) => save.mutate(notice)}
      onEnd={editing && noticeState(editing, new Date()) !== 'ended' ? () => end.mutate(editing.id) : undefined}
    />
  );
  const list = <NoticeList busy={busy} chosen={two ? chosen : null} choose={may ? choose : undefined} beside={two} />;

  if (!may) return list;
  if (two) {
    return (
      <Columns
        main={list}
        side={
          <View style={styles.side} testID="notice-side">
            <Lead header>{editing ? words('admin.shell.editNotice') : words('admin.notices.newNotice')}</Lead>
            {editor}
          </View>
        }
      />
    );
  }
  return (
    <>
      {list}
      <Sheet
        visible={chosen !== null}
        title={editing ? words('admin.shell.editNotice') : words('admin.notices.newNotice')}
        onClose={() => choose(null)}
        testID="notice-sheet"
      >
        {editor}
      </Sheet>
    </>
  );
}

function NoticeList({ busy, chosen, choose, beside }: { busy: BusyList<Notice>; chosen: Chosen; choose?: (next: Chosen) => void; beside: boolean }) {
  const words = useWords();
  const now = useNow();
  // What people see comes from the notices on now, whatever the list below is narrowed to.
  const live = useQuery({ queryKey: ['owner-notices', 'live'], queryFn: () => liveNotices() });
  // The app's: the site draws its own band, from the same notices (Shows on).
  const showing = live.data ? noticeToShow(noticesFor(live.data, 'app'), {}, now) : null;
  const picked = (notice: Notice) => chosen !== null && !isNew(chosen) && chosen.id === notice.id;
  return (
    <>
      {choose ? (
        <ButtonRow atEdge>
          <Button
            label={words('admin.notices.newNotice')}
            icon={PlusIcon}
            // On a laptop the editor's own Save is the page's one amber button, and a blank new notice is already beside the list.
            variant={beside ? 'outline' : 'primary'}
            onPress={() => choose(beside ? null : { start: 'status' })}
            testID="notice-new"
          />
        </ButtonRow>
      ) : null}
      <Section label={words('admin.shell.whatPeopleSee')} bare testID="what-people-see">
        {showing ? <NoticePreview notice={showing} /> : <Meta style={styles.words}>{live.data ? words('admin.shell.nothingShowing') : BLANK}</Meta>}
        <Meta style={styles.words}>{words('admin.shell.onePerScreen')}</Meta>
      </Section>
      <Section label={words('admin.notices.every')} bare testID="notices-every">
        <BusyListView
          busy={busy}
          name="notices"
          placeholder={words('admin.notices.searchPlaceholder')}
          noun={(count: string) => words('admin.notices.count', { count })}
          columns={NOTICE_TABLE(words)}
          tableRow={(notice) => {
            const state = noticeState(notice, now);
            const starts = listTime(notice.startsAt, now, ownerZone(), false);
            return (
              <TableRow
                key={notice.id}
                columns={NOTICE_TABLE(words)}
                cells={{
                  title: notice.title,
                  kind: <Chip label={KIND_LABEL[notice.kind]} tone={notice.kind === 'status' ? 'hazard' : 'quiet'} />,
                  on: words(`admin.notices.place.${notice.showsOn}` as const),
                  state: STATE_LABEL[state],
                  starts,
                }}
                quiet={['on', 'state', 'starts']}
                chosen={picked(notice)}
                onPress={choose ? () => choose(notice) : undefined}
                accessibilityLabel={[notice.title, KIND_LABEL[notice.kind], words(`admin.notices.on.${notice.showsOn}` as const), STATE_LABEL[state], noticeWindow(notice, now)].join(', ')}
                testID={`notice-row-${notice.id}`}
              />
            );
          }}
          row={(notice) => (
            <Row
              key={notice.id}
              title={notice.title}
              meta={`${noticeLine(notice, now)}, ${words(`admin.notices.on.${notice.showsOn}` as const)}`}
              trailing={<Chip label={KIND_LABEL[notice.kind]} tone={notice.kind === 'status' ? 'hazard' : 'quiet'} />}
              current={picked(notice)}
              chevron={choose !== undefined}
              onPress={choose ? () => choose(notice) : undefined}
              testID={`notice-row-${notice.id}`}
            />
          )}
          empty={{ icon: MegaphoneIcon, title: words('admin.shell.noNotices'), body: words('admin.shell.noNoticesBody') }}
          foot={(last) => words('common.list.backTo', { day: listTime(last.startsAt, now, ownerZone(), false) })}
        />
      </Section>
    </>
  );
}

const styles = StyleSheet.create({
  side: { gap: SPACE.lg },
  // Words on the page start where a card's do, as the section's label over them.
  words: { paddingHorizontal: INSET },
});
