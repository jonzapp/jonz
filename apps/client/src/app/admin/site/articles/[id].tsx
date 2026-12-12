import { articlePath } from '@app/core';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { ExternalLinkIcon, FileTextIcon } from 'lucide-react-native';

import { ARTICLES_KEY, openOnSite, ownerArticle } from '@/api/articles';
import { ArticleEditor } from '@/components/admin/article-editor';
import { useOwnerMay } from '@/components/admin/use-owner-may';
import { EmptyState } from '@/components/empty-state';
import { IconButton } from '@/components/icon-button';
import { PanelOutline } from '@/components/page-outlines';
import { ReadFailed } from '@/components/read-state';
import { Screen } from '@/components/screen';
import { TitleBar } from '@/components/title-bar';
import { Waiting } from '@/components/waiting';
import { useWords } from '@/hooks/use-words';

/** One article in the editor, named by its short name, with Open it on the site in the bar once it's published. */
export default function ArticlePage() {
  const words = useWords();
  const may = useOwnerMay('articles:write');
  const { id } = useLocalSearchParams<{ id: string }>();
  const read = useQuery({ queryKey: [...ARTICLES_KEY, 'one', id], queryFn: () => ownerArticle(id) });
  const article = read.data ?? null;
  const open =
    article?.state === 'published' ? (
      <IconButton icon={ExternalLinkIcon} label={words('admin.article.openOnSite')} onPress={() => openOnSite(articlePath(article.slug))} testID="article-open" />
    ) : undefined;
  return (
    <Screen
      spreads
      bar={<TitleBar title={article?.name ?? words('admin.site.page')} back={'/admin/site' as never} backLabel={words('admin.site.page')} right={open} />}
      testID="admin-article"
    >
      {read.isPending ? (
        <Waiting ready={false} outline={<PanelOutline sections={[1, 3]} button />} />
      ) : read.isError ? (
        <ReadFailed onRetry={() => void read.refetch()} />
      ) : article === null ? (
        <EmptyState icon={FileTextIcon} title={words('admin.article.notFound')} />
      ) : (
        // A fresh editor for each article; a save reads it again without starting the words over.
        <ArticleEditor key={article.id} saved={article} may={may} />
      )}
    </Screen>
  );
}
