// Paddle Billing: pure logic (no database, no network) — webhook signature check and how Paddle
// objects map to this app's subscriptions, licences, payments and refunds. Unit-tested in tests/paddle-core.test.ts.
import { createHmac, timingSafeEqual } from "node:crypto";

/** Max age of a webhook signature (replay protection). */
export const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

/**
 * Verifies the `Paddle-Signature` header ("ts=1671552777;h1=<hex>[;h1=<hex>]") of a webhook:
 * HMAC-SHA256 of `${ts}:${rawBody}` with the notification destination's secret key.
 * Several h1 values can be present while a secret is being rotated; any one matching is enough.
 */
export function verifyPaddleSignature(header: string | null, rawBody: string, secret: string, now = Date.now()): boolean {
  if (!header || !secret) return false;
  const parts = header.split(";").map((p) => p.trim().split("="));
  const ts = parts.find(([k]) => k === "ts")?.[1];
  const signatures = parts.filter(([k]) => k === "h1").map(([, v]) => v ?? "");
  if (!ts || !/^\d+$/.test(ts) || !signatures.length) return false;
  if (Math.abs(now / 1000 - Number(ts)) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${ts}:${rawBody}`).digest();
  return signatures.some((sig) => {
    if (!/^[0-9a-f]{64}$/i.test(sig)) return false;
    const given = Buffer.from(sig, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** For tests and local tooling: the header Paddle would send for this body. */
export function signPaddleBody(rawBody: string, secret: string, ts = Math.floor(Date.now() / 1000)) {
  return `ts=${ts};h1=${createHmac("sha256", secret).update(`${ts}:${rawBody}`).digest("hex")}`;
}

export type PaddleEvent = { event_id: string; event_type: string; occurred_at: string; data: Record<string, unknown> };

type PaddleSubscription = {
  id: string;
  status: string;
  customer_id?: string | null;
  items?: { price?: { id?: string; billing_cycle?: { interval?: string; frequency?: number } } }[];
  current_billing_period?: { starts_at?: string; ends_at?: string } | null;
  scheduled_change?: { action?: string; effective_at?: string } | null;
  canceled_at?: string | null;
  custom_data?: Record<string, unknown> | null;
};

/** Paddle's subscription statuses → ours (same words). Unknown statuses are treated as not paid. */
const SUBSCRIPTION_STATUSES = ["active", "trialing", "past_due", "paused", "canceled"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** Days a past-due subscription keeps working while Paddle retries the payment. */
export const PAST_DUE_GRACE_DAYS = 7;

export type SubscriptionChange = {
  providerSubscriptionId: string;
  providerCustomerId: string | null;
  priceId: string | null;
  interval: "month" | "year";
  status: SubscriptionStatus;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: Date | null;
  organizationId: string | null;
  /** What the linked licence should become. */
  licence: { status: "active" | "suspended" | "cancelled"; expiresAt: Date | null };
};

const date = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);
const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86_400_000);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A subscription.* event's data → what to store. Null when it isn't a usable subscription object. */
export function subscriptionChange(data: Record<string, unknown>): SubscriptionChange | null {
  const s = data as unknown as PaddleSubscription;
  if (typeof s.id !== "string" || !s.id.startsWith("sub_")) return null;
  const status = (SUBSCRIPTION_STATUSES as readonly string[]).includes(s.status) ? (s.status as SubscriptionStatus) : "past_due";
  const price = s.items?.[0]?.price;
  const interval = price?.billing_cycle?.interval === "year" ? "year" : "month";
  const end = date(s.current_billing_period?.ends_at);
  const orgId = typeof s.custom_data?.organizationId === "string" && UUID.test(s.custom_data.organizationId) ? s.custom_data.organizationId : null;
  const licence: SubscriptionChange["licence"] =
    status === "canceled"
      ? { status: "cancelled", expiresAt: date(s.canceled_at) ?? new Date() }
      : status === "paused"
        ? { status: "suspended", expiresAt: end }
        : status === "past_due"
          ? { status: "active", expiresAt: end ? addDays(end, PAST_DUE_GRACE_DAYS) : null }
          : // active / trialing: valid to the end of the paid period, plus a day for the renewal to arrive
            { status: "active", expiresAt: end ? addDays(end, 1) : null };
  return {
    providerSubscriptionId: s.id,
    providerCustomerId: s.customer_id ?? null,
    priceId: price?.id ?? null,
    interval,
    status,
    currentPeriodStart: date(s.current_billing_period?.starts_at),
    currentPeriodEnd: end,
    cancelAtPeriodEnd: s.scheduled_change?.action === "cancel",
    canceledAt: date(s.canceled_at),
    organizationId: orgId,
    licence,
  };
}

export type PaymentRecord = {
  providerTransactionId: string;
  providerSubscriptionId: string | null;
  invoiceNumber: string | null;
  amountCents: number;
  currency: string;
  paidAt: Date | null;
  organizationId: string | null;
};

/** A transaction.completed event → the payment (invoice) to record. */
export function paymentRecord(data: Record<string, unknown>): PaymentRecord | null {
  const t = data as {
    id?: string;
    status?: string;
    subscription_id?: string | null;
    invoice_number?: string | null;
    currency_code?: string;
    billed_at?: string | null;
    updated_at?: string;
    details?: { totals?: { grand_total?: string; total?: string } };
    custom_data?: Record<string, unknown> | null;
  };
  if (typeof t.id !== "string" || !t.id.startsWith("txn_") || t.status !== "completed") return null;
  const total = Number(t.details?.totals?.grand_total ?? t.details?.totals?.total);
  if (!Number.isFinite(total)) return null;
  const orgId = typeof t.custom_data?.organizationId === "string" && UUID.test(t.custom_data.organizationId) ? t.custom_data.organizationId : null;
  return {
    providerTransactionId: t.id,
    providerSubscriptionId: t.subscription_id ?? null,
    invoiceNumber: t.invoice_number ?? null,
    amountCents: Math.round(total),
    currency: (t.currency_code ?? "USD").toUpperCase(),
    paidAt: date(t.billed_at) ?? date(t.updated_at),
    organizationId: orgId,
  };
}

/** An approved refund (adjustment.created / adjustment.updated) → the amount to add to the payment's refunds. */
export function refundRecord(data: Record<string, unknown>): { adjustmentId: string; providerTransactionId: string; refundedCents: number } | null {
  const a = data as { id?: string; action?: string; status?: string; transaction_id?: string; totals?: { total?: string } };
  if (a.action !== "refund" || a.status !== "approved" || typeof a.transaction_id !== "string" || typeof a.id !== "string") return null;
  const total = Number(a.totals?.total);
  if (!Number.isFinite(total)) return null;
  return { adjustmentId: a.id, providerTransactionId: a.transaction_id, refundedCents: Math.round(total) };
}

/** The payment's status once refunds are taken into account. */
export function paymentStatus(amountCents: number, refundedCents: number) {
  if (refundedCents <= 0) return "completed";
  return refundedCents >= amountCents ? "refunded" : "partially_refunded";
}
