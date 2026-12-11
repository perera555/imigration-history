"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { prisma } from "./prisma";
import { flash } from "./flash";
import { audit } from "./audit";
import { isUuid } from "./data";
import { hasPermission, requireAdmin, requireSuperAdmin } from "./session";
import { paddleApi } from "./paddle";

export type BillingState = { error?: string; ok?: string } | undefined;

async function requireBilling() {
  const session = await requireAdmin();
  if (!hasPermission(session, "billing.manage")) redirect("/admin");
  return session;
}

/** Cancels at the end of the paid period (Paddle confirms by webhook; access continues until then). */
export async function cancelSubscriptionAction(subscriptionId: string) {
  const session = await requireBilling();
  if (!isUuid(subscriptionId)) return;
  const sub = await prisma().subscription.findFirst({ where: { id: subscriptionId, organizationId: session.organizationId } });
  if (!sub) return;
  try {
    await paddleApi(`/subscriptions/${sub.providerSubscriptionId}/cancel`, { method: "POST", body: { effective_from: "next_billing_period" } });
    await prisma().subscription.update({ where: { id: sub.id }, data: { cancelAtPeriodEnd: true } });
    await audit(session, "subscription.cancel_requested", { type: "subscription", id: sub.id });
    await flash("Subscription will end at the end of the paid period. Your records are kept.");
  } catch (error) {
    await flash(error instanceof Error ? error.message : "Could not cancel.", "error");
  }
  refresh();
}

/** Opens Paddle's customer portal (payment method, invoices, cancel) for the organisation's subscription. */
export async function openBillingPortal() {
  const session = await requireBilling();
  const sub = await prisma().subscription.findFirst({
    where: { organizationId: session.organizationId, providerCustomerId: { not: null } },
    orderBy: { createdAt: "desc" },
  });
  if (!sub?.providerCustomerId) {
    await flash("No subscription yet.", "error");
    redirect("/admin/billing");
  }
  let url: string | undefined;
  try {
    const portal = await paddleApi<{ urls?: { general?: { overview?: string } } }>(`/customers/${sub.providerCustomerId}/portal-sessions`, {
      method: "POST",
      body: { subscription_ids: [sub.providerSubscriptionId] },
    });
    url = portal.urls?.general?.overview;
  } catch (error) {
    await flash(error instanceof Error ? error.message : "Could not open the billing portal.", "error");
  }
  redirect(url && url.startsWith("https://") ? url : "/admin/billing");
}

// ───────── super-admin ─────────

/** Full refund through Paddle. The payment is marked refunded when Paddle's approved-refund webhook arrives. */
export async function refundPaymentAction(paymentId: string, form: FormData) {
  const session = await requireSuperAdmin();
  if (!isUuid(paymentId)) return;
  const payment = await prisma().payment.findUnique({ where: { id: paymentId } });
  if (!payment || payment.status === "refunded") return;
  const reason = String(form.get("reason") ?? "").trim().slice(0, 200) || "Refund requested";
  try {
    await paddleApi("/adjustments", {
      method: "POST",
      body: { action: "refund", type: "full", transaction_id: payment.providerTransactionId, reason },
    });
    await audit(session, "payment.refund_requested", { type: "payment", id: payment.providerTransactionId, organizationId: payment.organizationId }, { reason });
    await flash("Refund requested. Paddle confirms it (usually within minutes); the payment then shows as refunded.");
  } catch (error) {
    await flash(error instanceof Error ? error.message : "Refund failed.", "error");
  }
  refresh();
}

const cents = (v: FormDataEntryValue | null) => {
  const n = Number(String(v ?? "").trim());
  return Number.isFinite(n) && n >= 0 && n < 1_000_000 ? Math.round(n * 100) : null;
};
const priceId = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : /^pri_[a-z0-9]{10,40}$/i.test(s) ? s : undefined;
};

/** Prices shown on the pricing page, and the Paddle price ids that decide the plan of a subscription. */
export async function savePlanAction(code: string, _: BillingState, form: FormData): Promise<BillingState> {
  const session = await requireSuperAdmin();
  const monthly = cents(form.get("priceMonthly"));
  const yearly = cents(form.get("priceYearly"));
  const pm = priceId(form.get("paddlePriceMonthly"));
  const py = priceId(form.get("paddlePriceYearly"));
  if (monthly === null || yearly === null) return { error: "Prices must be numbers like 29 or 29.99." };
  if (pm === undefined || py === undefined) return { error: "Paddle price ids look like pri_01h…" };
  // One Paddle price = one plan, so a subscription's plan is never ambiguous.
  const ids = [pm, py].filter((x): x is string => !!x);
  if (pm && pm === py) return { error: "Monthly and yearly need different Paddle prices." };
  if (ids.length) {
    const clash = await prisma().plan.findFirst({
      where: { code: { not: code }, OR: [{ paddlePriceMonthly: { in: ids } }, { paddlePriceYearly: { in: ids } }] },
    });
    if (clash) return { error: `That Paddle price is already linked to ${clash.name}.` };
  }
  const updated = await prisma().plan.updateMany({
    where: { code },
    data: { priceMonthlyCents: monthly, priceYearlyCents: yearly, paddlePriceMonthly: pm, paddlePriceYearly: py },
  });
  if (!updated.count) return { error: "Unknown plan." };
  await audit(session, "plan.updated", { type: "plan", id: code }, { monthly, yearly, pm, py });
  refresh();
  return { ok: "Saved." };
}
