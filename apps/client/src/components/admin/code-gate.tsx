import { BIN_NIGHT, type QrShape } from '@app/core';
import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { CheckIcon, CopyIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { checkCode, enrollFactor, verifiedFactor } from '@/api/owner';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { CodeBoxes } from '@/components/code-boxes';
import { ReadFailed } from '@/components/read-state';
import { Chip } from '@/components/status-mark';
import { Body, Meta, Title } from '@/components/text';
import { TextButton } from '@/components/text-button';
import { Wordmark } from '@/components/wordmark';
import { CONTENT_MAX, FONT, GROUP_RADIUS, GUTTER, INSET, SPACE, TABULAR, useTheme } from '@/theme';
import { Waiting } from '@/components/waiting';
import { OutlinePlate } from '@/components/outline';
import { DoorOutline } from '@/components/page-outlines';
import { useWords } from '@/hooks/use-words';

/**
 * The second lock on the admin page: the owner's code from an authenticator
 * app. The first time, it adds the authenticator (a QR code to scan, or a key
 * to type); every time after, it asks for the code. Passing it raises this
 * session to aal2, which the database checks on every admin read and write.
 */
export function CodeGate({ onPassed }: { onPassed: () => void }) {
  const factor = useQuery({ queryKey: ['owner-factor'], queryFn: verifiedFactor, staleTime: Infinity });
  if (factor.isPending) return <Waiting ready={false} outline={<DoorOutline />} />;
  if (factor.isError) return <ReadFailed onRetry={() => void factor.refetch()} />;
  return factor.data ? <EnterCode factorId={factor.data} onPassed={onPassed} /> : <AddAuthenticator onPassed={onPassed} />;
}

/**
 * The page the lock sits on. It scrolls: adding the authenticator (the code
 * to scan, the key, Copy key, then the code field) is taller than a phone,
 * and the keyboard takes half of what's left. Taps go through while the
 * keyboard is up, so Check the code works first time.
 */
function Frame({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  const words = useWords();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={[styles.frame, { backgroundColor: colors.background }]}
      contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + SPACE.xxl }]}
      keyboardShouldPersistTaps="handled"
      testID="code-gate"
    >
      <View style={styles.column}>
        <View style={styles.brand}>
          <Wordmark size={20} />
          <Chip label={words('admin.shell.owner')} />
        </View>
        <Title>{title}</Title>
        <Body muted>{body}</Body>
        {children}
      </View>
    </ScrollView>
  );
}

/** The code field and its button: checks the code, and raises this session to aal2 when it passes. */
function CodeForm({ factorId, label, onPassed }: { factorId: string; label: string; onPassed: () => void }) {
  const words = useWords();
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string | undefined>();
  const [checking, setChecking] = useState(false);
  const submit = async (typed = code) => {
    setChecking(true);
    const ok = await checkCode(factorId, typed);
    setChecking(false);
    if (ok) onPassed();
    else setProblem(words('admin.shell.wrongCode'));
  };
  return (
    <>
      <CodeBoxes
        label={words('admin.shell.codeLabel')}
        value={code}
        onChangeText={(typed) => {
          setCode(typed);
          setProblem(undefined);
        }}
        onFilled={(typed) => void submit(typed)}
        editable={!checking}
        autoFocus
        problem={problem}
        onSubmitEditing={() => void submit()}
        testID="admin-code"
      />
      <Button label={label} onPress={() => void submit()} disabled={code.length !== 6 || checking} testID="admin-code-submit" />
    </>
  );
}

/**
 * The owner's code asked for in place, under what needs it (a connected
 * app's switch, approving its admin change): a line saying why, the code,
 * and its button. Without an authenticator yet, the way to add one: the
 * admin page, where the lock is set up.
 */
export function CodeAsk({
  ask,
  noAuthenticator,
  label,
  onPassed,
  testID,
}: {
  ask: string;
  noAuthenticator: string;
  label: string;
  onPassed: () => void;
  testID?: string;
}) {
  const words = useWords();
  const factor = useQuery({ queryKey: ['owner-factor'], queryFn: verifiedFactor, staleTime: Infinity });
  if (factor.isPending) return null;
  if (factor.isError) return <ReadFailed onRetry={() => void factor.refetch()} />;
  if (!factor.data) {
    return (
      <View style={styles.ask} testID={testID ? `${testID}-none` : undefined}>
        <Meta>{noAuthenticator}</Meta>
        <ButtonRow>
          <Button href="/admin" variant="outline" label={words('admin.shell.open')} />
        </ButtonRow>
      </View>
    );
  }
  return (
    <View style={styles.ask} testID={testID}>
      <Meta>{ask}</Meta>
      <CodeForm factorId={factor.data} label={label} onPassed={onPassed} />
    </View>
  );
}

function EnterCode({ factorId, onPassed }: { factorId: string; onPassed: () => void }) {
  const words = useWords();
  return (
    <Frame title={words('admin.shell.codeTitle')} body={words('admin.shell.codeBody')}>
      <CodeForm factorId={factorId} label={words('admin.shell.open')} onPassed={onPassed} />
    </Frame>
  );
}

function AddAuthenticator({ onPassed }: { onPassed: () => void }) {
  const words = useWords();
  const { colors } = useTheme();
  const factor = useQuery({ queryKey: ['owner-enroll'], queryFn: enrollFactor, staleTime: Infinity, gcTime: 0 });
  return (
    <Frame title={words('admin.shell.lockTitle')} body={words('admin.shell.lockBody')}>
      {factor.isPending ? <Waiting ready={false} outline={<OutlinePlate height={QR_SIZE} />} /> : null}
      {factor.isError ? <ReadFailed onRetry={() => void factor.refetch()} /> : null}
      {factor.data ? (
        <>
          {factor.data.qr ? <QrCode qr={factor.data.qr} /> : null}
          {Platform.OS !== 'web' ? (
            <TextButton label={words('admin.shell.addToPasswords')} onPress={() => void Linking.openURL(factor.data.uri)} />
          ) : null}
          {/* Never a silent gap: without a code to scan, say to type the key. */}
          <Meta testID={factor.data.qr ? undefined : 'admin-no-qr'}>{factor.data.qr ? words('admin.shell.copyKey') : words('admin.shell.noQr')}</Meta>
          <Text selectable style={[styles.key, { color: colors.foreground }]} testID="admin-key">
            {factor.data.secret.replace(/(.{4})/g, '$1 ').trim()}
          </Text>
          <CopyKey secret={factor.data.secret} />
          <CodeForm factorId={factor.data.id} label={words('admin.shell.added')} onPassed={onPassed} />
        </>
      ) : null}
    </Frame>
  );
}

/**
 * Copies the key as it is, without the spaces that make it readable, which
 * every authenticator app accepts. The button says it's done for a few
 * seconds, like Copy link on the invite sheet.
 */
function CopyKey({ secret }: { secret: string }) {
  const words = useWords();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 3000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <Button
      variant="outline"
      icon={copied ? CheckIcon : CopyIcon}
      label={copied ? words('admin.shell.keyCopied') : words('admin.shell.copyKeyButton')}
      onPress={() =>
        void Clipboard.setStringAsync(secret).then(
          () => setCopied(true),
          () => undefined, // Not allowed here: the key is on screen to select.
        )
      }
      testID="admin-copy-key"
    />
  );
}

const QR_SIZE = 200;

/**
 * The code to scan, centred in its own square. A QR code scans only dark on
 * light, so it keeps daylight's colours whatever the theme. Its quiet border
 * is part of the drawing, so the card needs no padding of its own.
 */
function QrCode({ qr }: { qr: QrShape }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.qr, { backgroundColor: BIN_NIGHT.light.card, borderColor: colors.border }]} testID="admin-qr">
      <Svg width={QR_SIZE} height={QR_SIZE} viewBox={`0 0 ${qr.size} ${qr.size}`}>
        <Path d={qr.path} fill={BIN_NIGHT.light.cardForeground} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1 },
  page: { flexGrow: 1, alignItems: 'center', paddingHorizontal: GUTTER + INSET, paddingTop: SPACE.xxl * 2 },
  column: { width: '100%', maxWidth: CONTENT_MAX / 1.4, gap: SPACE.lg },
  brand: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  ask: { gap: SPACE.sm },
  qr: { alignSelf: 'center', borderRadius: GROUP_RADIUS, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  key: { fontFamily: FONT.bold, fontSize: 17, letterSpacing: 2, ...TABULAR },
});
