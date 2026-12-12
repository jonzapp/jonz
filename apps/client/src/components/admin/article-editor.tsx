import { articleFieldProblems, fieldsOf, localDate, newArticleFields, previewPage, slugFrom, type ArticleFields, type ArticleState, type OwnerArticle } from '@app/core';
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { EyeIcon, ExternalLinkIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ARTICLES_KEY, deleteArticle, openOnSite, previewArticle, saveArticle } from '@/api/articles';
import { SharingFields, SharingLooks, SettingsFields, WriteTab } from '@/components/admin/article-fields';
import { ownerZone } from '@/components/admin/audit-entry';
import { SiteFrame } from '@/components/admin/site-frame';
import { Alert } from '@/components/alert';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { ConfirmSheet } from '@/components/confirm-sheet';
import { Columns, useColumns } from '@/components/screen';
import { Segmented } from '@/components/segmented';
import { Lead, Meta } from '@/components/text';
import { TextButton } from '@/components/text-button';
import { useToast } from '@/components/toast';
import { useNow } from '@/hooks/use-now';
import { useWords } from '@/hooks/use-words';
import { SPACE } from '@/theme';

// The owner's article editor (docs/specs/owner-admin.md, "Site"), as drawn
// on 12 December: Write, Sharing and Settings over one set of fields, saved
// together. On a laptop the article sits beside it as the site will draw it
// (a preview the site keeps for an hour), or, on Sharing, its sign and its
// search result; on a phone Preview opens the same page.

type Tab = 'write' | 'sharing' | 'settings';

/** How long the words rest before the preview is drawn again: not one for every letter. */
const PREVIEW_REST = 1200;

type Save = UseMutationResult<string, Error, ArticleFields>;

/** Saving, as the owner: says so, reads the lists again, and takes a new article to its own page. */
function useArticleSave(saved: OwnerArticle | null): Save {
  const words = useWords();
  const toast = useToast();
  const router = useRouter();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (fields: ArticleFields) => saveArticle(saved?.id ?? null, fields),
    onSuccess: (id, fields) => {
      const said = { published: 'admin.article.published', archived: 'admin.article.takenOff', draft: 'admin.article.saved' } as const;
      toast.show(words(saved?.state === 'archived' && fields.state === 'archived' ? 'admin.article.saved' : said[fields.state]));
      void client.invalidateQueries({ queryKey: ARTICLES_KEY });
      if (!saved) router.replace(`/admin/site/articles/${id}` as never);
    },
  });
}

/** The article as the editor has it, kept by the site for an hour once the words rest: where to draw it, or null before the first. */
function usePreviewPath(fields: ArticleFields, today: string): string | null {
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const wait = setTimeout(() => {
      previewArticle(previewPage(fields, today)).then(
        (made) => live && setPath(made),
        () => undefined,
      );
    }, PREVIEW_REST);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [fields, today]);
  return path;
}

/**
 * The editor: the three tabs over one set of fields, the save buttons
 * under them, and beside them on a laptop how it reads or how it's shared.
 * Without articles:write (support) it reads, with nothing to save.
 */
export function ArticleEditor({ saved, may }: { saved: OwnerArticle | null; may: boolean }) {
  const words = useWords();
  const two = useColumns();
  const today = localDate(useNow(), ownerZone());
  const [tab, setTab] = useState<Tab>('write');
  const [fields, setFields] = useState<ArticleFields>(() => (saved ? fieldsOf(saved) : newArticleFields(today)));
  // A new article's address follows its title until it's typed in.
  const [named, setNamed] = useState(saved !== null);
  const change = (patch: Partial<ArticleFields>) => {
    if ('slug' in patch) setNamed(true);
    setFields((was) => {
      const next = { ...was, ...patch };
      return !named && 'title' in patch ? { ...next, slug: slugFrom(next.title) } : next;
    });
  };
  const save = useArticleSave(saved);
  const props = { fields, change };
  const form = (
    <View style={styles.form}>
      <Segmented
        label={words('admin.article.tabs')}
        options={(['write', 'sharing', 'settings'] as const).map((t) => ({ value: t, label: words(`admin.article.tab.${t}` as const) }))}
        value={tab}
        onChange={setTab}
        equal
        testID="article-tabs"
      />
      {tab === 'write' ? <WriteTab {...props} /> : tab === 'sharing' ? <SharingFields {...props} /> : <SettingsFields {...props} saved={saved} today={today} />}
      {tab === 'sharing' && !two ? <SharingLooks fields={fields} saved={saved} /> : null}
      {may ? <ArticleSaving fields={fields} saved={saved} save={save} phone={!two} today={today} /> : null}
      {may && tab === 'settings' && saved ? <PutAway fields={fields} saved={saved} save={save} /> : null}
    </View>
  );
  if (!two) return form;
  const side = tab === 'sharing' ? <SharingLooks fields={fields} saved={saved} /> : <PreviewSide fields={fields} today={today} />;
  return <Columns main={form} side={<View style={styles.side}>{side}</View>} />;
}

/** Beside the editor on a laptop: the article as the site will draw it, and a way to open that page on its own. */
function PreviewSide({ fields, today }: { fields: ArticleFields; today: string }) {
  const words = useWords();
  const path = usePreviewPath(fields, today);
  return (
    <>
      <Lead header>{words('admin.article.howItReads')}</Lead>
      <SiteFrame path={path ?? 'about:blank'} title={words('admin.article.howItReads')} />
      {path ? <TextButton label={words('admin.article.openPreview')} icon={ExternalLinkIcon} onPress={() => openOnSite(path)} align="start" testID="article-open-preview" /> : null}
    </>
  );
}

/** Which buttons save an article, by where it is now: publishing first, then keeping it where it is. */
const BUTTONS: Record<ArticleState, { main: 'publish' | 'publishChanges' | 'publishAgain'; keep: { label: 'saveDraft' | 'save'; state: ArticleState } | null }> = {
  draft: { main: 'publish', keep: { label: 'saveDraft', state: 'draft' } },
  published: { main: 'publishChanges', keep: null },
  archived: { main: 'publishAgain', keep: { label: 'save', state: 'archived' } },
};

/** Publish, or keep it as it is; what stops either, said first; and where the article is now. On a phone, Preview too. */
function ArticleSaving({ fields, saved, save, phone, today }: { fields: ArticleFields; saved: OwnerArticle | null; save: Save; phone: boolean; today: string }) {
  const words = useWords();
  const [problems, setProblems] = useState<string[]>([]);
  const state = (saved?.state ?? 'draft') as ArticleState;
  const { main, keep } = BUTTONS[state];
  const go = (to: ArticleState) => {
    const found = articleFieldProblems(fields, to === 'published');
    setProblems(found);
    if (found.length === 0) save.mutate({ ...fields, state: to });
  };
  const waiting = save.isPending ? save.variables?.state : null;
  return (
    <View style={styles.group}>
      {problems.map((p) => (
        <Alert key={p} message={p} testID="article-problem" />
      ))}
      {save.error ? <Alert message={save.error.message} /> : null}
      <ButtonRow>
        <Button label={words(`admin.article.${main}`)} busy={waiting === 'published'} busyLabel={words('admin.article.publishing')} onPress={() => go('published')} testID="article-publish" />
        {keep ? (
          <Button variant="outline" label={words(`admin.article.${keep.label}`)} busy={waiting === keep.state} busyLabel={words('admin.article.saving')} onPress={() => go(keep.state)} testID="article-save" />
        ) : null}
      </ButtonRow>
      {phone ? <PreviewButton fields={fields} today={today} /> : null}
      <Meta>{words('admin.article.stateMeta', { state })}</Meta>
    </View>
  );
}

/** On a phone: the article as the editor has it, opened on the site. */
function PreviewButton({ fields, today }: { fields: ArticleFields; today: string }) {
  const words = useWords();
  const make = useMutation({ mutationFn: () => previewArticle(previewPage(fields, today)), onSuccess: openOnSite });
  return (
    <ButtonRow>
      <Button variant="outline" icon={EyeIcon} label={words('admin.article.preview')} busy={make.isPending} busyLabel={words('admin.article.previewing')} onPress={() => make.mutate()} testID="article-preview" />
    </ButtonRow>
  );
}

/** At the foot of Settings: a published article is taken off the site first; one that isn't can be deleted, after Are you sure. */
function PutAway({ fields, saved, save }: { fields: ArticleFields; saved: OwnerArticle; save: Save }) {
  const words = useWords();
  const toast = useToast();
  const router = useRouter();
  const client = useQueryClient();
  const [asking, setAsking] = useState(false);
  const remove = useMutation({
    mutationFn: () => deleteArticle(saved.id),
    onSuccess: () => {
      setAsking(false);
      toast.show(words('admin.article.deleted'));
      void client.invalidateQueries({ queryKey: ARTICLES_KEY });
      router.dismissTo('/admin/site' as never);
    },
  });
  if (saved.state === 'published') {
    return (
      <View style={styles.group}>
        <ButtonRow atEdge>
          <Button variant="outline" label={words('admin.article.takeOff')} busy={save.isPending} busyLabel={words('admin.article.takingOff')} onPress={() => save.mutate({ ...fields, state: 'archived' })} testID="article-take-off" />
        </ButtonRow>
        <Meta>{words('admin.article.takeOffMeta')}</Meta>
      </View>
    );
  }
  return (
    <View style={styles.group}>
      <ButtonRow atEdge>
        <Button variant="hazard" label={words('admin.article.delete')} onPress={() => setAsking(true)} testID="article-delete" />
      </ButtonRow>
      <Meta>{words('admin.article.deleteMeta')}</Meta>
      <ConfirmSheet
        visible={asking}
        title={words('admin.article.deleteTitle', { title: saved.title })}
        body={words('admin.article.deleteBody')}
        confirmLabel={words('admin.article.delete')}
        busy={remove.isPending}
        busyLabel={words('admin.article.deleting')}
        problem={remove.error?.message}
        onConfirm={() => remove.mutate()}
        onClose={() => setAsking(false)}
        testID="article-delete-sheet"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACE.lg },
  group: { gap: SPACE.sm },
  side: { gap: SPACE.lg },
});
