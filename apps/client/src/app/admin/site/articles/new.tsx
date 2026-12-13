import { ArticleEditor } from '@/components/admin/article-editor';
import { Screen } from '@/components/screen';
import { TitleBar } from '@/components/title-bar';
import { useWords } from '@/hooks/use-words';

/** A new article: the editor with nothing in it yet, a draft until it's published. Saving it opens its own page. */
export default function NewArticlePage() {
  const words = useWords();
  return (
    <Screen spreads bar={<TitleBar title={words('admin.article.new')} back={'/admin/site' as never} backLabel={words('admin.site.page')} />} testID="admin-article-new">
      <ArticleEditor saved={null} may />
    </Screen>
  );
}
