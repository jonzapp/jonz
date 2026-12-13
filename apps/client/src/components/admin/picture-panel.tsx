import { ARTICLE_STATE_LABEL, articlePath, figureLine, fileSize, PICTURE_MOST, pictureShape, sitePictureSrc, type ArticleState, type OwnerPictureRow, type PictureUse } from '@app/core';
import { useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { FileTextIcon, HouseIcon, UploadIcon } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { apiBase } from '@/api/base';
import { deletePicture, pickPictures, PICTURES_KEY, savePicture, SITE_SETTINGS_KEY, type PickedPicture } from '@/api/site';
import type { ListPage } from '@/components/admin/busy-list';
import { Alert } from '@/components/alert';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { ConfirmSheet } from '@/components/confirm-sheet';
import { CopyLine } from '@/components/copy-line';
import { Field } from '@/components/field';
import { Photo } from '@/components/photo';
import { Row, RowIcon } from '@/components/row';
import { Section } from '@/components/section';
import { Meta } from '@/components/text';
import { useToast } from '@/components/toast';
import { useWords } from '@/hooks/use-words';
import { RADIUS, SPACE, TAP } from '@/theme';

// One of the site's pictures (docs/specs/owner-admin.md, "Site", Pictures):
// beside the list on a laptop, in a sheet on a phone. It shows big, with
// its name and what it shows, the line that puts it in an article, and
// where it's used; Save, Replace, and Delete while nothing uses it.

/** How tall a picture shows here: big enough to see, short enough to leave its fields in view. */
const BIG = 320;

/** Where a picture's file is read from: the page's own address on the web, the API's on a phone. */
const pictureUri = (picture: { path: string }) => `${apiBase()}${sitePictureSrc(picture.path)}`;

/** A small picture at the start of a row, as long as the row is tall. */
export function PictureThumb({ picture }: { picture: OwnerPictureRow }) {
  return <Photo uri={pictureUri(picture)} label={picture.alt || picture.name} style={styles.thumb} />;
}

/** One place a picture shows, as a row: an article (opening it in the editor), or a place on the front door. */
function UseRow({ use }: { use: PictureUse }) {
  const words = useWords();
  if (use.kind === 'door') {
    return <Row title={words('admin.pictures.frontDoor')} meta={words(`admin.siteSettings.slot.${use.slot}` as 'admin.siteSettings.slot.hero')} leading={<RowIcon icon={HouseIcon} />} />;
  }
  const state = ARTICLE_STATE_LABEL[use.state as ArticleState] ?? use.state;
  return <Row title={use.title} meta={`${state}, ${articlePath(use.slug)}`} leading={<RowIcon icon={FileTextIcon} />} href={`/admin/site/articles/${use.id}` as never} chevron />;
}

/** A picture the Pictures list has read, by its id: for a phone's page of one, opened from the list. */
export function useListedPicture(id: string): OwnerPictureRow | null {
  const client = useQueryClient();
  const pages = client.getQueriesData<InfiniteData<ListPage<OwnerPictureRow>>>({ queryKey: [...PICTURES_KEY, 'all'] });
  for (const [, data] of pages) {
    const found = data?.pages.flatMap((page) => page.items).find((p) => p.id === id);
    if (found) return found;
  }
  return null;
}

/** What the panel shows and does after a change: `onGone` once it's deleted, `onSaved` once it's saved (a phone's page goes back). */
interface PanelProps {
  picture: OwnerPictureRow;
  may: boolean;
  onGone: () => void;
  onSaved?: () => void;
}

/** The panel: the picture, its fields, its line, where it's used, and its buttons (none for support, who can't write). */
export function PicturePanel({ picture, may, onGone, onSaved }: PanelProps) {
  const words = useWords();
  const toast = useToast();
  const client = useQueryClient();
  const [name, setName] = useState(picture.name);
  const [alt, setAlt] = useState(picture.alt);
  const [file, setFile] = useState<PickedPicture | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = file ?? picture;
  const save = useMutation({
    mutationFn: () => savePicture(picture, { name, alt, file }),
    onSuccess: () => {
      toast.show(words(file ? 'admin.pictures.replaced' : 'admin.pictures.saved'));
      setFile(null);
      void client.invalidateQueries({ queryKey: PICTURES_KEY });
      void client.invalidateQueries({ queryKey: SITE_SETTINGS_KEY });
      onSaved?.();
    },
  });
  const replace = async () => {
    setProblem(null);
    try {
      const [picked] = await pickPictures(words);
      if (picked) setFile(picked);
    } catch (e) {
      setProblem((e as Error).message);
    }
  };
  const used = picture.uses.length > 0;
  return (
    <View style={styles.panel} testID="picture-panel">
      <Photo uri={file ? file.uri : pictureUri(picture)} label={alt || name} style={[styles.big, { aspectRatio: shown.width / shown.height }]} testID="picture-big" />
      <Meta>{file ? words('admin.pictures.newFile', { shape: pictureShape(file) }) : words('admin.pictures.shapeSize', { shape: pictureShape(picture), size: fileSize(picture.bytes) })}</Meta>
      <Field label={words('admin.pictures.name')} value={name} onChangeText={setName} maxLength={PICTURE_MOST.name} editable={may} testID="picture-name" />
      <Field label={words('admin.pictures.alt')} hint={words('admin.pictures.altHint')} value={alt} onChangeText={setAlt} maxLength={PICTURE_MOST.alt} multiline editable={may} testID="picture-alt" />
      <CopyLine value={figureLine(picture.id)} label={words('admin.pictures.figure')} testID="picture-figure" />
      <Section label={words('admin.pictures.usedOn')} testID="picture-uses">
        {used ? picture.uses.map((use) => <UseRow key={use.kind === 'door' ? `door-${use.slot}` : use.id} use={use} />) : <Row title={words('admin.pictures.nowhere')} />}
      </Section>
      {may ? (
        <View style={styles.group}>
          {problem || save.error ? <Alert message={problem ?? save.error?.message ?? ''} /> : null}
          <ButtonRow>
            <Button label={words('admin.pictures.save')} busy={save.isPending} busyLabel={words('admin.pictures.saving')} onPress={() => save.mutate()} testID="picture-save" />
            <Button variant="outline" icon={UploadIcon} label={words('admin.pictures.replace')} onPress={() => void replace()} testID="picture-replace" />
          </ButtonRow>
          <Meta>{words(file ? 'admin.pictures.replaceMeta' : used ? 'admin.pictures.usedMeta' : 'admin.pictures.unusedMeta')}</Meta>
          {used ? null : <DeletePicture picture={picture} onGone={onGone} />}
        </View>
      ) : null}
    </View>
  );
}

/** Delete, for a picture nothing shows, after Are you sure. */
function DeletePicture({ picture, onGone }: { picture: OwnerPictureRow; onGone: () => void }) {
  const words = useWords();
  const toast = useToast();
  const client = useQueryClient();
  const [asking, setAsking] = useState(false);
  const remove = useMutation({
    mutationFn: () => deletePicture(picture.id),
    onSuccess: () => {
      setAsking(false);
      toast.show(words('admin.pictures.deleted'));
      void client.invalidateQueries({ queryKey: PICTURES_KEY });
      onGone();
    },
  });
  return (
    <>
      <ButtonRow atEdge>
        <Button variant="hazard" label={words('admin.pictures.delete')} onPress={() => setAsking(true)} testID="picture-delete" />
      </ButtonRow>
      <ConfirmSheet
        visible={asking}
        title={words('admin.pictures.deleteTitle', { name: picture.name })}
        body={words('admin.pictures.deleteBody')}
        confirmLabel={words('admin.pictures.delete')}
        busy={remove.isPending}
        busyLabel={words('admin.pictures.deleting')}
        problem={remove.error?.message}
        onConfirm={() => remove.mutate()}
        onClose={() => setAsking(false)}
        testID="picture-delete-sheet"
      />
    </>
  );
}

const styles = StyleSheet.create({
  panel: { gap: SPACE.lg },
  group: { gap: SPACE.sm },
  big: { height: BIG, maxWidth: '100%', alignSelf: 'flex-start', borderRadius: RADIUS },
  thumb: { width: TAP, height: TAP, borderRadius: RADIUS },
});
