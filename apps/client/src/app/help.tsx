import { HELP_PAGE, OPEN_GUIDE_PATH } from '@app/core';
import { BookOpenIcon } from 'lucide-react-native';

import { goToSite } from '@/api/site-door';
import { LegalPage } from '@/components/legal/legal-page';
import { Row, RowIcon } from '@/components/row';
import { Section } from '@/components/section';
import { useMembership } from '@/hooks/use-membership';
import { useWords } from '@/hooks/use-words';

/**
 * jonz.app/help: how to reach Jonz, from inside the app or by email, open
 * to anyone (docs/specs/report-a-problem.md, step 2). The README and
 * CONTRIBUTING send people here instead of GitHub issues. The guide comes
 * first, as it may answer the question before they ask: someone in a house
 * reads their house's, with its own numbers, and anyone else the open
 * guide, the site's page at /guide, with a new house's.
 */
export default function Help() {
  const words = useWords();
  const { session, house } = useMembership();
  const housed = session !== null && house !== null;
  const guide = (
    <Section label={words('door.guide.helpLabel')} testID="help-guide">
      <Row
        leading={<RowIcon icon={BookOpenIcon} />}
        title={words('door.guide.title')}
        meta={words(housed ? 'door.guide.helpMeta' : 'door.guide.openMeta')}
        {...(housed ? { href: '/house/guide' as const } : { onPress: () => goToSite(OPEN_GUIDE_PATH) })}
        chevron
        testID="to-guide"
      />
    </Section>
  );
  return <LegalPage page={HELP_PAGE} tab={words('common.title.help')} top={guide} testID="help-screen" />;
}
