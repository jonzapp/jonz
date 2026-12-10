import "server-only";

import { CURRENCIES, type Currency } from "@app/core";
import type Stripe from "stripe";

import type { AdminClient } from "@/lib/supabase/admin";

/**
 * What a paid House Pass invoice says the buyer paid, for Split the Pass
 * (docs/specs/house-pass.md): the amount Stripe took, after any promotion,
 * and the time it paid for. Read from the invoice in the event itself, so
 * it needs nothing more from Stripe. Null for an invoice that isn't a
 * subscription's, took nothing (the free month's), or is in a currency the
 * Pass isn't sold in.
 */
export interface PassPayment {
  invoiceId: string;
  subscriptionId: string;
  metadata: Record<string, string>;
  amountMinor: number;
  currency: Currency;
  paidAt: Date;
  startsAt: Date;
  endsAt: Date;
}

export function passPaymentOf(invoice: Stripe.Invoice): PassPayment | null {
  const details = invoice.parent?.subscription_details;
  if (!details || invoice.amount_paid <= 0) return null;
  const currency = invoice.currency.toUpperCase();
  if (!(CURRENCIES as readonly string[]).includes(currency)) return null;
  // The time paid for is the plan's line: the one taking money that runs
  // latest (a switch of plan also carries a credit for the old one).
  const line = invoice.lines.data
    .filter((l) => l.amount > 0 && l.period.end > l.period.start)
    .sort((a, b) => b.period.end - a.period.end)[0];
  if (!line) return null;
  const paid = invoice.status_transitions.paid_at ?? invoice.created;
  return {
    invoiceId: invoice.id,
    subscriptionId: typeof details.subscription === "string" ? details.subscription : details.subscription.id,
    metadata: details.metadata ?? {},
    amountMinor: invoice.amount_paid,
    currency: currency as Currency,
    paidAt: new Date(paid * 1000),
    startsAt: new Date(line.period.start * 1000),
    endsAt: new Date(line.period.end * 1000),
  };
}

/**
 * Keeps a paid House Pass invoice for the house it paid for, so the ledger
 * splits its cost (house_ledger_pass). The house is the one paying with the
 * subscription now; a Pass its buyer is carrying to their next house isn't
 * any house's until it lands, so it isn't split; one from before the house
 * kept its billing goes by the house it was bought for. The same invoice
 * twice is kept once.
 */
export async function recordPassPayment(
  db: AdminClient,
  payment: PassPayment,
): Promise<"payment" | "ignored"> {
  const [{ data: paying, error: payingError }, { data: carried, error: carriedError }] = await Promise.all([
    db.from("house_pass_billing").select("house_id").eq("stripe_subscription_id", payment.subscriptionId).maybeSingle(),
    db.from("moving_pass_billing").select("move_id").eq("stripe_subscription_id", payment.subscriptionId).limit(1),
  ]);
  if (payingError) throw new Error(`Couldn't read the House Pass billing: ${payingError.message}`);
  if (carriedError) throw new Error(`Couldn't read the moving House Pass: ${carriedError.message}`);
  if (!paying && carried?.length) return "ignored";
  const houseId = paying?.house_id ?? payment.metadata.house_id;
  if (!houseId) return "ignored";

  const { data: house, error: houseError } = await db
    .from("houses")
    .select("pass_bought_by")
    .eq("id", houseId)
    .maybeSingle();
  if (houseError) throw new Error(`Couldn't read the house: ${houseError.message}`);
  if (!house) return "ignored";

  const { error } = await db.from("pass_payments").upsert(
    {
      house_id: houseId,
      paid_by: payment.metadata.buyer ?? house.pass_bought_by,
      amount_minor: payment.amountMinor,
      currency: payment.currency,
      paid_at: payment.paidAt.toISOString(),
      starts_at: payment.startsAt.toISOString(),
      ends_at: payment.endsAt.toISOString(),
      stripe_invoice_id: payment.invoiceId,
    },
    { onConflict: "stripe_invoice_id", ignoreDuplicates: true },
  );
  if (error) throw new Error(`Couldn't keep the House Pass payment: ${error.message}`);
  return "payment";
}
