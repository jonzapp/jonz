import { humanError, type OfferView, type PassPurchase } from '@app/core';
import { useMutation, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { readOffer, takeOffer } from '@/api/offer';
import { leaveFor, passCheckoutOpen } from '@/api/pass';
import { Alert } from '@/components/alert';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { Door, Sign, SignHeading } from '@/components/front-door/door';
import { PageTitle } from '@/components/page-title';
import { ReadFailed } from '@/components/read-state';
import { Row, RowTick } from '@/components/row';
import { SignInPanel } from '@/components/sign-in-panel';
import { Body, Meta } from '@/components/text';
import { useMembership } from '@/hooks/use-membership';
import { SPACE } from '@/theme';
import { Waiting } from '@/components/waiting';
import { DoorOutline } from '@/components/page-outlines';
import { useWords } from '@/hooks/use-words';

/**
 * An offer's link: /offer/CODE. Open to anyone, like a join link, on a taped
 * sign: what it gives, the owner's note, what each plan costs with it. Signed
 * out, Sign in to use it signs you in here, so the code survives. Signed in,
 * Use it for whoever it's for: a free Pass is given there and then, and money
 * off or months free go on to Stripe Checkout with the offer on. Never who
 * else it's for. (The parameter is `offerCode`, not `code`: the web's Google
 * redirect comes back with a `?code=` of its own, and a refusal with `?error=`.)
 */
export default function Offer() {
  const words = useWords();
  const { offerCode, error } = useLocalSearchParams<{ offerCode: string; error?: string }>();
  const { session } = useMembership();
  const [signingIn, setSigningIn] = useState(Boolean(error));
  const read = useQuery({
    queryKey: ['offer', offerCode, session?.user.id ?? null],
    queryFn: () => readOffer(offerCode),
  });

  return (
    <Door testID="offer-screen">
      <PageTitle page={read.data?.title ?? words('door.offer.page')} />
      {!session && signingIn ? (
        <SignInPanel next={`/offer/${offerCode}`} failed={Boolean(error)} />
      ) : read.isPending ? (
        <Waiting ready={false} outline={<DoorOutline />} />
      ) : read.isError ? (
        <Sign>
          <SignHeading title={words('door.offer.page')} />
          <ReadFailed onRetry={() => void read.refetch()} />
        </Sign>
      ) : read.data === null ? (
        <Sign testID="offer-unknown">
          <SignHeading title={words('door.offer.unknown')} body={words('door.offer.unknownBody')} />
          <Button href="/" variant="outline" label={words('door.offer.goHome')} />
        </Sign>
      ) : read.data.state === 'ended' ? (
        <Sign testID="offer-ended">
          <SignHeading title={words('door.offer.ended')} body={words('door.offer.endedBody')} />
          <Button href="/" variant="outline" label={words('door.offer.goHome')} />
        </Sign>
      ) : (
        <LiveOffer view={read.data} signedIn={Boolean(session)} onSignIn={() => setSigningIn(true)} />
      )}
    </Door>
  );
}

function LiveOffer({ view, signedIn, onSignIn }: { view: OfferView; signedIn: boolean; onSignIn: () => void }) {
  const words = useWords();
  const { house } = useMembership();
  const gift = view.kind === 'gift';
  const [plan, setPlan] = useState<PassPurchase | null>(view.prices[0]?.plan ?? null);
  const use = useMutation({
    mutationFn: (houseId: string) => takeOffer(houseId, gift ? 'yearly' : (plan ?? 'yearly'), view.code),
    onSuccess: (url) => {
      // A free Pass answers the Pass page, here on the site; anything else is Stripe's.
      if (gift) router.replace('/house/pass' as never);
      else leaveFor(url);
    },
  });

  const you = view.you;
  const mine = you ? (you.houses.find((h) => h.id === house?.id) ?? you.houses[0] ?? null) : null;
  // The plan check is made again with the plan picked; the rest stand.
  const refusal = mine?.refusal && mine.refusal !== 'offer_plan' ? humanError({ message: mine.refusal }) : null;
  const canBuy = gift || passCheckoutOpen();

  return (
    <Sign testID="offer-sign">
      <SignHeading above={words('door.offer.giftFrom')} title={view.title} body={view.sentence} />
      {view.note ? <Body testID="offer-note">{view.note}</Body> : null}
      {gift || view.prices.length === 0 ? null : (
        <View style={styles.prices} testID="offer-prices">
          {view.prices.map((p) => (
            <Row
              key={p.plan}
              title={p.label}
              meta={p.then ?? undefined}
              trailing={
                view.prices.length > 1 && signedIn ? (
                  <View style={styles.price}>
                    <Body>{p.first}</Body>
                    <RowTick on={plan === p.plan} />
                  </View>
                ) : (
                  p.first
                )
              }
              selected={view.prices.length > 1 && signedIn ? plan === p.plan : undefined}
              onPress={view.prices.length > 1 && signedIn ? () => setPlan(p.plan) : undefined}
              testID={`offer-price-${p.plan}`}
            />
          ))}
        </View>
      )}

      {!signedIn ? (
        <Button label={words('door.offer.signIn')} onPress={onSignIn} testID="offer-sign-in" />
      ) : !you ? null : !you.forYou ? (
        <Alert message={humanError({ message: 'offer_not_yours' })} testID="offer-not-yours" />
      ) : !mine ? (
        <View style={styles.group}>
          <Body muted>{words('door.offer.noHouse')}</Body>
          <ButtonRow>
            <Button href="/welcome" label={words('door.offer.startHouse')} />
          </ButtonRow>
        </View>
      ) : refusal ? (
        <View style={styles.group}>
          <Alert message={refusal} testID="offer-refused" />
          <ButtonRow>
            <Button href="/today" variant="outline" label={words('door.offer.goToHouse')} />
          </ButtonRow>
        </View>
      ) : !canBuy ? (
        <Meta testID="offer-web-only">{Platform.OS === 'web' ? words('house.pass.checkoutClosed') : words('door.offer.webOnly')}</Meta>
      ) : (
        <View style={styles.group}>
          {use.error ? <Alert message={use.error.message} /> : null}
          <ButtonRow>
            <Button
              label={words('house.promotion.useIt')}
              busyLabel={words('door.offer.using')}
              onPress={() => use.mutate(mine.id)}
              // Busy on through the way to checkout, after the server said yes.
              busy={use.isPending || use.isSuccess}
              testID="offer-use"
            />
          </ButtonRow>
          <Meta>{gift ? words('door.offer.noCard') : words('door.offer.payNext')}</Meta>
        </View>
      )}
      {you ? <Meta testID="offer-you">{words('door.offer.signedInAs', { email: you.email })}</Meta> : null}
    </Sign>
  );
}

const styles = StyleSheet.create({
  price: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  prices: { gap: SPACE.xs },
  group: { gap: SPACE.sm },
});
