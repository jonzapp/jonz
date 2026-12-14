import { googleReturn, signInLine, type SignInProvider } from '@app/core';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { appleSignInAvailable, signInWithApple, signInWithGoogle, type SignInResult } from '@/api/auth';
import { ON_STAGING } from '@/api/staging';
import { Alert } from '@/components/alert';
import { AppleIcon } from '@/components/apple-icon';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { DemoSignIn } from '@/components/demo-sign-in';
import { EmailSignIn } from '@/components/email-sign-in';
import { DoorFoot, Sign, SignHeading } from '@/components/front-door/door';
import { GoogleIcon } from '@/components/google-icon';
import { Meta } from '@/components/text';
import { TextLink } from '@/components/text-link';
import { RADIUS, SPACE, TAP, useTheme } from '@/theme';
import { useWords } from '@/hooks/use-words';

/**
 * Sign-in: Apple then Google on iOS and the web (where Apple shows once it's
 * switched on), Google on Android, then an email and password
 * (EmailSignIn), on the page's taped sign, with the small print under it. Microsoft is off until Jonz is a verified Microsoft publisher
 * (docs/brand/README.md). The sign-in screen is this on its own; a join link
 * shows it in place, so the code survives. `next` is where signing in leads
 * (the front door's choice, or the join link): the line under the heading
 * names it, and the web comes back from Google carrying it (core's
 * googleReturn). `failed` says Google already turned the web back once. On
 * staging, the demo house's housemates follow (DemoSignIn).
 */
export function SignInPanel({
  next,
  failed: failedBefore = false,
  reason,
}: {
  next?: string;
  failed?: boolean;
  /** The line under the heading, in place of the usual one: an invite names its house ("Sign in to join Flat 3."). */
  reason?: string;
}) {
  const words = useWords();
  const { scheme } = useTheme();
  const [apple, setApple] = useState(false);
  const [busy, setBusy] = useState<SignInProvider | null>(null);
  // The iPhone draws Apple's own button; the web, a button like Google's beside it.
  const appleOwnButton = apple && Platform.OS !== 'web';
  const appleInRow = apple && Platform.OS === 'web';
  const appleWaits = appleOwnButton && busy === 'Apple';
  const [failed, setFailed] = useState<SignInProvider | 'return' | null>(failedBefore ? 'return' : null);

  useEffect(() => {
    let active = true;
    appleSignInAvailable()
      .then((available) => {
        if (active) setApple(available);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function attempt(provider: SignInProvider, signIn: () => Promise<SignInResult>) {
    setBusy(provider);
    setFailed(null);
    try {
      // Redirected: the page is leaving for Google, so stay busy.
      if ((await signIn()) !== 'redirected') setBusy(null);
    } catch (reason) {
      console.warn(`${provider} sign-in failed`, reason);
      setFailed(provider);
      setBusy(null);
    }
  }

  return (
    <>
      <Sign testID="sign-in-panel">
        <SignHeading
          title={words('door.signIn.heading')}
          // Apple's line about which account to use still comes first.
          body={reason && !apple ? reason : signInLine(next, words, apple)}
        />

        {failed ? <Alert message={failed === 'return' ? words('door.signIn.returnFailed') : words('door.signIn.failed', { provider: failed })} /> : null}

        <View style={styles.ways}>
          {appleOwnButton ? (
            // Apple's own button: its look is Apple's rule, not Bin Night's.
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={
                scheme === 'dark'
                  ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                  : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
              }
              cornerRadius={RADIUS}
              style={styles.apple}
              onPress={() => void attempt('Apple', signInWithApple)}
              testID="apple-sign-in"
            />
          ) : null}

          <ButtonRow stacked>
            {appleInRow ? (
              <Button
                variant="outline"
                icon={AppleIcon}
                label={words('door.signIn.apple')}
                busyLabel={words('door.signIn.appleBusy')}
                busy={busy === 'Apple'}
                onPress={() => void attempt('Apple', signInWithApple)}
                testID="apple-sign-in"
              />
            ) : null}
            <Button
              variant="outline"
              icon={GoogleIcon}
              label={words('door.signIn.google')}
              busyLabel={words('door.signIn.googleBusy')}
              busy={busy === 'Google'}
              // Apple's own button is outside the row: this holds still while it signs in.
              disabled={appleWaits}
              onPress={() => void attempt('Google', () => signInWithGoogle(googleReturn(next)))}
              testID="google-sign-in"
            />
          </ButtonRow>

          <Meta>{words('door.signIn.sameAccount')}</Meta>
        </View>

        <EmailSignIn />

        {ON_STAGING ? <DemoSignIn /> : null}
      </Sign>

      <DoorFoot>
        <Meta>{words('door.signIn.terms')}</Meta>
        <View style={styles.legal}>
          <TextLink href="/privacy" label={words('door.signIn.privacy')} small />
          <TextLink href="/terms" label={words('door.signIn.termsLink')} small />
        </View>
      </DoorFoot>
    </>
  );
}

const styles = StyleSheet.create({
  ways: { gap: SPACE.sm },
  apple: { height: TAP, width: '100%' },
  legal: { flexDirection: 'row', gap: SPACE.lg },
});
