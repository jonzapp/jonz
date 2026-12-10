import { rulesMarkdown, rulesText, type HouseAgreement } from '@app/core';
import * as Clipboard from 'expo-clipboard';
import { CheckIcon, CopyIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';

import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { GroupItem } from '@/components/group';
import { Doc } from '@/components/reply/reply';
import { Section } from '@/components/section';
import { useWords } from '@/hooks/use-words';

/** How long Copy the rules says Rules copied after a tap, as Copy does. */
const DONE_MS = 2000;

/**
 * The house's rules as the maker writes them from what's picked above, set
 * as Help's pages are (Doc), and "Copy the rules" under them, which puts
 * them on the clipboard as plain words for the group chat and says Rules
 * copied for a moment. They follow every change as it's made.
 */
export function RulesWritten({ agreement }: { agreement: HouseAgreement }) {
  const words = useWords();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), DONE_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await Clipboard.setStringAsync(rulesText(agreement, words));
      setCopied(true);
    } catch {
      // Not allowed (an insecure page, say): the rules are on screen to select, and the button stays as it was.
    }
  }

  return (
    <Section label={words('door.rules.yours')} testID="rules-written">
      <GroupItem>
        <Doc source={rulesMarkdown(agreement, words)} testID="rules-doc" />
      </GroupItem>
      <GroupItem>
        <ButtonRow>
          <Button
            variant="outline"
            icon={copied ? CheckIcon : CopyIcon}
            label={copied ? words('door.rules.copied') : words('door.rules.copy')}
            onPress={() => void copy()}
            testID="copy-rules"
          />
        </ButtonRow>
      </GroupItem>
    </Section>
  );
}
