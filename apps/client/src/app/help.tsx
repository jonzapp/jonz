import { HELP_PAGE } from '@app/core';
import { BookOpenIcon } from 'lucide-react-native';

import { LegalPage } from '@/components/legal/legal-page';
import { Row, RowIcon } from '@/components/row';
import { Section } from '@/components/section';
import { useMembership } from '@/hooks/use-membership';
import { useWords } from '@/hooks/use-words';

/**
 * jonz.app/help: how to reach Jonz, from inside the app or by email, open
 * to anyone (docs/specs/report-a-problem.md, step 2). The README and
 * CONTRIBUTING send people here instead of GitHub issues. Someone in a
 * house finds the guide first, as it may answer the question before they
 * ask (it's written with their house's numbers, so only for them).
 */
export default function Help() {
  const words = useWords();
  const { session, house } = useMembership();
  const guide =
    session && house ? (
      <Section label={words('door.guide.helpLabel')} testID="help-guide">
        <Row
          leading={<RowIcon icon={BookOpenIcon} />}
          title={words('door.guide.title')}
          meta={words('door.guide.helpMeta')}
          href="/house/guide"
          chevron
          testID="to-guide"
        />
      </Section>
    ) : undefined;
  return <LegalPage page={HELP_PAGE} tab={words('common.title.help')} top={guide} testID="help-screen" />;
}
