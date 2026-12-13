import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { setAppOwner } from '@/api/connected-apps';
import { ownerStatus } from '@/api/owner';
import { CodeAsk } from '@/components/admin/code-gate';
import { Row } from '@/components/row';
import { Switch } from '@/components/switch';
import { useToastIfAny } from '@/components/toast';
import { useWords } from '@/hooks/use-words';
import { SPACE } from '@/theme';

/**
 * The owner's switch on a connected app's sheet (Glyn's pick, 13 Dec 2026:
 * "Yes, a switch per app"): on, the app may use the admin pages as them,
 * drafts going straight through and anything bigger waiting for their OK. Only
 * the owner role sees it (support never can), and turning it on needs their
 * code this session: asked here, under the switch, unless they've passed it
 * already. Off needs nothing. It saves at once, like every Switch. Only
 * Claude's own connections may have it (`allowed`): any other app's row says
 * so, with no switch, unless it's somehow on, so it can still be turned off.
 */
export function AppOwnerRow({ app, on, allowed, onSaved }: { app: { id: string; name: string }; on: boolean; allowed: boolean; onSaved: (on: boolean) => void }) {
  const words = useWords();
  const toast = useToastIfAny();
  const client = useQueryClient();
  const status = useQuery({ queryKey: ['owner-status'], queryFn: ownerStatus, staleTime: 60_000 });
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  if (status.data?.role !== 'owner') return null;
  if (!allowed && !on) {
    return <Row title={words('people.connectedApps.owner')} meta={words('people.connectedApps.ownerClaudeOnly')} metaLines={3} testID="app-owner-row" />;
  }

  async function save(next: boolean) {
    setSaving(true);
    try {
      await setAppOwner(app.id, next);
      onSaved(next);
      setAsking(false);
      toast?.show(words(next ? 'people.connectedApps.ownerSaved' : 'people.connectedApps.ownerRemoved', { app: app.name }));
    } catch (reason) {
      toast?.show(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  }

  function change(next: boolean) {
    if (next && !status.data?.mfa) setAsking(true);
    else void save(next);
  }

  return (
    <View style={styles.group}>
      <Row
        title={words('people.connectedApps.owner')}
        meta={words(on ? 'people.connectedApps.ownerOn' : 'people.connectedApps.ownerOff')}
        metaLines={3}
        trailing={
          <Switch
            value={on || asking}
            onChange={(next) => (asking && !next ? setAsking(false) : change(next))}
            label={words('people.connectedApps.owner')}
            disabled={saving}
            testID="app-owner"
          />
        }
        testID="app-owner-row"
      />
      {asking ? (
        <CodeAsk
          ask={words('people.connectedApps.ownerCode')}
          noAuthenticator={words('people.connectedApps.ownerNoAuthenticator')}
          label={words('people.connectedApps.ownerTurnOn')}
          onPassed={() => {
            void client.invalidateQueries({ queryKey: ['owner-status'] });
            void save(true);
          }}
          testID="app-owner-code"
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACE.sm },
});
