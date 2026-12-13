import type { SiteLanguage } from '@app/core';
import { ExternalLinkIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { openOnSite } from '@/api/articles';
import { SiteFrame } from '@/components/admin/site-frame';
import { SiteSettingsForm } from '@/components/admin/site-settings-form';
import { useOwnerMay } from '@/components/admin/use-owner-may';
import { useSiteSettings } from '@/components/admin/use-site-settings';
import { PanelOutline } from '@/components/page-outlines';
import { ReadFailed } from '@/components/read-state';
import { Columns, Screen, useColumns } from '@/components/screen';
import { Lead } from '@/components/text';
import { TextButton } from '@/components/text-button';
import { TitleBar } from '@/components/title-bar';
import { Waiting } from '@/components/waiting';
import { useWords } from '@/hooks/use-words';
import { SPACE } from '@/theme';

/** Where the front door is drawn for the owner, with the settings as just saved (apps/site, /articles/preview/door/[lang]). */
const doorPreview = (lang: SiteLanguage) => `/articles/preview/door/${lang}`;

/**
 * Site settings (docs/specs/owner-admin.md, "Site"), from the Site page:
 * the form, and beside it on a laptop the front door as it is now, in the
 * language whose words are being changed, drawn again after each save.
 */
export default function SiteSettingsPage() {
  const words = useWords();
  const may = useOwnerMay('site:write');
  const read = useSiteSettings();
  const [lang, setLang] = useState<SiteLanguage>('en');
  const [saves, setSaves] = useState(0);
  return (
    <Screen spreads bar={<TitleBar title={words('admin.siteSettings.page')} back={'/admin/site' as never} backLabel={words('admin.site.page')} />} testID="admin-site-settings">
      {read.isPending ? (
        <Waiting ready={false} outline={<PanelOutline sections={[5, 4, 3]} button />} />
      ) : read.isError ? (
        <ReadFailed onRetry={() => void read.refetch()} />
      ) : (
        <Body form={<SiteSettingsForm saved={read.data.settings} may={may} lang={lang} setLang={setLang} onSaved={() => setSaves((n) => n + 1)} />} lang={lang} saves={saves} />
      )}
    </Screen>
  );
}

/** The form, with a way to open the front door under it on a phone; on a laptop, the front door beside it. */
function Body({ form, lang, saves }: { form: ReactNode; lang: SiteLanguage; saves: number }) {
  const words = useWords();
  const two = useColumns();
  const open = <TextButton label={words('admin.siteSettings.openDoor')} icon={ExternalLinkIcon} onPress={() => openOnSite(doorPreview(lang))} align="start" testID="site-settings-open" />;
  if (!two) {
    return (
      <View style={styles.side}>
        {form}
        {open}
      </View>
    );
  }
  const side = (
    <View style={styles.side}>
      <Lead header>{words('admin.siteSettings.howItLooks')}</Lead>
      <SiteFrame path={`${doorPreview(lang)}?saves=${saves}`} title={words('admin.siteSettings.howItLooks')} />
      {open}
    </View>
  );
  return <Columns main={form} side={side} />;
}

const styles = StyleSheet.create({
  side: { gap: SPACE.lg },
});
