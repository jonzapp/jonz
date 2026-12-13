import { fileSize, listTime, PICTURE_FACETS, type OwnerPictureRow, type Words } from '@app/core';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ImagesIcon, UploadIcon } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { addPicture, pickPictures, pictureFilter, picturesCount, picturesPage, PICTURES_KEY, type PictureCursor } from '@/api/site';
import { ownerZone } from '@/components/admin/audit-entry';
import { BusyListView, useBusyList, type BusyList } from '@/components/admin/busy-list';
import { PicturePanel, PictureThumb } from '@/components/admin/picture-panel';
import { useOwnerMay } from '@/components/admin/use-owner-may';
import { Alert } from '@/components/alert';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { Row } from '@/components/row';
import { Columns, Screen, useColumns } from '@/components/screen';
import { TableRow, type TableColumn } from '@/components/table';
import { TitleBar } from '@/components/title-bar';
import { useToast } from '@/components/toast';
import { useNow } from '@/hooks/use-now';
import { useWords } from '@/hooks/use-words';
import { SPACE } from '@/theme';

/** Every picture's columns on a laptop: the picture, its name, where it's used, its size and when it was added. */
const TABLE = (words: Words): readonly TableColumn[] => [
  { key: 'pic', label: '', width: 64 },
  { key: 'name', label: words('admin.pictures.columns.name'), flex: 1 },
  { key: 'used', label: words('admin.pictures.columns.used'), width: 128 },
  { key: 'size', label: words('admin.pictures.columns.size'), width: 88 },
  { key: 'added', label: words('admin.pictures.columns.added'), width: 96, end: true },
];

/** Where a picture is used, in a few words. */
const usedOn = (picture: OwnerPictureRow, words: Words) => (picture.uses.length ? words('admin.pictures.usedCount', { count: picture.uses.length }) : words('admin.pictures.notUsed'));

/**
 * The site's pictures (docs/specs/owner-admin.md, "Site", Pictures), from
 * the Site page: Upload pictures over every picture, the last changed
 * first, as a busy list (the one search box finds a name, and filters by
 * whether a page uses it). The picture chosen sits beside the list on a
 * laptop, and opens as its own page on a phone. Support sees them, and
 * changes nothing.
 */
export default function PicturesPage() {
  const words = useWords();
  const busy = useBusyList({
    key: [...PICTURES_KEY, 'all'],
    facets: PICTURE_FACETS,
    rows: (cursor: PictureCursor | null, ask) => picturesPage(cursor, pictureFilter(ask)),
    count: (ask) => picturesCount(pictureFilter(ask)),
  });
  return (
    <Screen
      spreads
      bar={<TitleBar title={words('admin.pictures.page')} back={'/admin/site' as never} backLabel={words('admin.site.page')} />}
      onNearEnd={busy.onNearEnd}
      testID="admin-pictures"
    >
      <Pictures busy={busy} />
    </Screen>
  );
}

/** Upload pictures: picks one or more, uploads each, and says how many went. */
function Upload({ two, onAdded }: { two: boolean; onAdded: (id: string) => void }) {
  const words = useWords();
  const toast = useToast();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const upload = async () => {
    setProblem(null);
    setBusy(true);
    try {
      const picked = await pickPictures(words);
      let last: string | null = null;
      for (const one of picked) last = await addPicture(one);
      if (last) {
        toast.show(words('admin.pictures.uploaded', { count: picked.length }));
        await client.invalidateQueries({ queryKey: PICTURES_KEY });
        onAdded(last);
      }
    } catch (e) {
      setProblem((e as Error).message);
      void client.invalidateQueries({ queryKey: PICTURES_KEY });
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.group}>
      {problem ? <Alert message={problem} /> : null}
      <ButtonRow atEdge>
        <Button
          label={words('admin.pictures.upload')}
          icon={UploadIcon}
          variant={two ? 'outline' : 'primary'}
          busy={busy}
          busyLabel={words('admin.pictures.uploading')}
          onPress={() => void upload()}
          testID="pictures-upload"
        />
      </ButtonRow>
    </View>
  );
}

/** The list, and on a laptop the picture chosen beside it. */
function Pictures({ busy }: { busy: BusyList<OwnerPictureRow> }) {
  const words = useWords();
  const two = useColumns();
  const may = useOwnerMay('site:write');
  const now = useNow();
  const zone = ownerZone();
  const router = useRouter();
  const [chosen, setChosen] = useState<string | null>(null);
  const shown = busy.items.find((p) => p.id === chosen) ?? busy.items[0];
  const pick = (picture: OwnerPictureRow) => (two ? setChosen(picture.id) : router.push(`/admin/site/pictures/${picture.id}` as never));
  const columns = TABLE(words);
  const list = (
    <>
      {may ? <Upload two={two} onAdded={setChosen} /> : null}
      <BusyListView
        busy={busy}
        name="pictures"
        placeholder={words('admin.pictures.searchPlaceholder')}
        noun={(count: string) => words('admin.pictures.count', { count })}
        columns={columns}
        tableRow={(p) => (
          <TableRow
            key={p.id}
            columns={columns}
            cells={{ pic: <PictureThumb picture={p} />, name: p.name, used: usedOn(p, words), size: fileSize(p.bytes), added: listTime(p.createdAt, now, zone, false) }}
            quiet={['used', 'size', 'added']}
            strong={['name']}
            chosen={p.id === shown?.id}
            onPress={() => pick(p)}
            accessibilityLabel={[p.name, usedOn(p, words)].join(', ')}
            testID={`picture-row-${p.id}`}
          />
        )}
        row={(p) => (
          <Row key={p.id} leading={<PictureThumb picture={p} />} title={p.name} meta={`${usedOn(p, words)}, ${fileSize(p.bytes)}`} onPress={() => pick(p)} chevron testID={`picture-row-${p.id}`} />
        )}
        empty={{ icon: ImagesIcon, title: words('admin.pictures.nothing'), body: words('admin.pictures.nothingBody') }}
      />
    </>
  );
  if (!two) return list;
  // A fresh panel for each picture, and again once it's saved, so its fields start from what's saved.
  const panel = shown ? <PicturePanel key={`${shown.id}-${shown.updatedAt}`} picture={shown} may={may} onGone={() => setChosen(null)} /> : <View />;
  return <Columns main={list} side={panel} />;
}

const styles = StyleSheet.create({
  group: { gap: SPACE.sm },
});
