import "server-only";
import { prisma } from "./prisma";
import { audit } from "./audit";
import { generateLicenceKey, hashLicenceKey, keyHint } from "./licence-core";
import { paymentRecord, paymentStatus, refundRecord, subscriptionChange, type PaddleEvent } from "./paddle-core";

// Paddle Billing integration (server side). Active only when the PADDLE_* environment variables exist:
//   PADDLE_ENV=sandbox|production, PADDLE_API_KEY, PADDLE_WEBHOOK_SECRET, NEXT_PUBLIC_PADDLE_CLIENT_TOKEN.
// Nothing is ever marked as paid without a webhook carrying a valid Paddle signature.

export const paddleConfigured = () => !!(process.env.PADDLE_API_KEY && process.env.PADDLE_WEBHOOK_SECRET && process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN);
export const paddleEnvironment = () => (process.env.PADDLE_ENV === "production" ? "production" : "sandbox");

function apiBase() {
  return paddleEnvironment() === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
}

/** Calls the Paddle API. Throws with Paddle's error message when the call fails. */
export async function paddleApi<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const key = process.env.PADDLE_API_KEY;
  if (!key) throw new Error("Payments are not set up yet (PADDLE_API_KEY missing).");
  const res = await fetch(apiBase() + path, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as { data?: T; error?: { detail?: string; code?: string } };
  if (!res.ok) throw new Error(json.error?.detail || `Paddle answered ${res.status}.`);
  return json.data as T;
}

// ───────── webhook processing ─────────

/**
 * Stores and applies one verified webhook event, once (event ids are unique). Returns what happened.
 * Out-of-order safety: subscription events carry the full current subscription, and a later event
 * always overwrites with Paddle's latest state.
 */
export async function processPaddleEvent(event: PaddleEvent): Promise<string> {
  const db = prisma();
  const existing = await db.webhookEvent.findUnique({ where: { provider_eventId: { provider: "paddle", eventId: event.event_id } } });
  if (existing?.processedAt) return "duplicate";
  const stored =
    existing ??
    (await db.webhookEvent.create({
      data: { provider: "paddle", eventId: event.event_id, type: event.event_type, payload: event as object },
    }));
  try {
    const result = await apply(event);
    await db.webhookEvent.update({ where: { id: stored.id }, data: { processedAt: new Date(), error: null } });
    return result;
  } catch (error) {
    await db.webhookEvent.update({ where: { id: stored.id }, data: { error: error instanceof Error ? error.message.slice(0, 500) : "failed" } });
    throw error;
  }
}

async function apply(event: PaddleEvent): Promise<string> {
  if (event.event_type.startsWith("subscription.")) return applySubscription(event);
  if (event.event_type === "transaction.completed") return applyPayment(event);
  if (event.event_type === "adjustment.created" || event.event_type === "adjustment.updated") return applyRefund(event);
  return "ignored";
}

async function applySubscription(event: PaddleEvent) {
  const change = subscriptionChange(event.data);
  if (!change) return "ignored: not a subscription";
  const db = prisma();
  const known = await db.subscription.findUnique({ where: { providerSubscriptionId: change.providerSubscriptionId } });
  const organizationId = known?.organizationId ?? change.organizationId;
  if (!organizationId || !(await db.organization.findUnique({ where: { id: organizationId } }))) {
    throw new Error("Subscription without a known organisation (custom_data.organizationId).");
  }
  // The plan comes from the price id we configured — never from anything the buyer's browser sent.
  const plan = change.priceId
    ? await db.plan.findFirst({ where: { OR: [{ paddlePriceMonthly: change.priceId }, { paddlePriceYearly: change.priceId }] } })
    : null;
  if (!plan) throw new Error(`No plan is linked to Paddle price ${change.priceId ?? "(none)"}.`);

  const values = {
    planCode: plan.code,
    interval: change.interval,
    status: change.status,
    providerCustomerId: change.providerCustomerId,
    currentPeriodStart: change.currentPeriodStart,
    currentPeriodEnd: change.currentPeriodEnd,
    cancelAtPeriodEnd: change.cancelAtPeriodEnd,
    canceledAt: change.canceledAt,
  };
  const sub = await db.subscription.upsert({
    where: { providerSubscriptionId: change.providerSubscriptionId },
    create: { ...values, organizationId, provider: "paddle", providerSubscriptionId: change.providerSubscriptionId },
    update: values,
  });

  // Its licence: created with the subscription, then kept in step with it.
  const licence = await db.licence.findFirst({ where: { subscriptionId: sub.id } });
  const now = new Date();
  if (!licence) {
    const key = generateLicenceKey(); // not shown to anyone: the licence is attached automatically
    const created = await db.licence.create({
      data: {
        keyHash: hashLicenceKey(key),
        keyHint: keyHint(key),
        organizationId,
        planCode: plan.code,
        status: change.licence.status,
        startsAt: now,
        activatedAt: now,
        expiresAt: change.licence.expiresAt,
        subscriptionId: sub.id,
        createdBy: "paddle",
        notes: `Paddle subscription ${change.providerSubscriptionId}`,
      },
    });
    await db.licenceEvent.create({ data: { licenceId: created.id, type: "created", actor: "paddle", detail: { subscription: change.providerSubscriptionId, plan: plan.code } } });
  } else {
    const before = licence.status;
    await db.licence.update({
      where: { id: licence.id },
      // A cancelled licence stays cancelled; a new subscription makes a new licence.
      data: before === "cancelled" ? {} : { planCode: plan.code, status: change.licence.status, expiresAt: change.licence.expiresAt },
    });
    const type = before === change.licence.status ? "renewed" : change.licence.status === "active" ? "resumed" : change.licence.status;
    if (before !== "cancelled") {
      await db.licenceEvent.create({ data: { licenceId: licence.id, type, actor: "paddle", detail: { event: event.event_type, status: change.status } } });
    }
  }
  await audit({ email: "paddle" }, `subscription.${change.status}`, { type: "subscription", id: sub.id, organizationId });
  return `subscription ${change.status}`;
}

async function applyPayment(event: PaddleEvent) {
  const p = paymentRecord(event.data);
  if (!p) return "ignored: not a completed transaction";
  const db = prisma();
  const sub = p.providerSubscriptionId ? await db.subscription.findUnique({ where: { providerSubscriptionId: p.providerSubscriptionId } }) : null;
  const organizationId = sub?.organizationId ?? p.organizationId;
  if (!organizationId) throw new Error("Payment without a known organisation.");
  await db.payment.upsert({
    where: { providerTransactionId: p.providerTransactionId },
    create: {
      organizationId,
      subscriptionId: sub?.id ?? null,
      providerTransactionId: p.providerTransactionId,
      invoiceNumber: p.invoiceNumber,
      amountCents: p.amountCents,
      currency: p.currency,
      status: "completed",
      paidAt: p.paidAt,
    },
    update: { invoiceNumber: p.invoiceNumber, paidAt: p.paidAt },
  });
  await audit({ email: "paddle" }, "payment.completed", { type: "payment", id: p.providerTransactionId, organizationId }, { amountCents: p.amountCents, currency: p.currency });
  return "payment recorded";
}

async function applyRefund(event: PaddleEvent) {
  const r = refundRecord(event.data);
  if (!r) return "ignored: not an approved refund";
  const db = prisma();
  // The same refund can arrive as adjustment.created and adjustment.updated: count it once.
  const counted = await db.webhookEvent.findFirst({
    where: {
      provider: "paddle",
      processedAt: { not: null },
      eventId: { not: event.event_id },
      payload: { path: ["data", "id"], equals: r.adjustmentId },
      AND: { payload: { path: ["data", "status"], equals: "approved" } },
    },
  });
  if (counted) return "refund already counted";
  const payment = await db.payment.findUnique({ where: { providerTransactionId: r.providerTransactionId } });
  if (!payment) throw new Error("Refund for an unknown payment.");
  const refundedCents = payment.refundedCents + r.refundedCents;
  await db.payment.update({ where: { id: payment.id }, data: { refundedCents, status: paymentStatus(payment.amountCents, refundedCents) } });
  await audit({ email: "paddle" }, "payment.refunded", { type: "payment", id: payment.providerTransactionId, organizationId: payment.organizationId }, { refundedCents: r.refundedCents });
  return "refund recorded";
}
