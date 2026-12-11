import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { hasPermission, requireAdmin } from "@/lib/session";
import { paddleConfigured } from "@/lib/paddle";
import { cancelSubscriptionAction, openBillingPortal } from "@/lib/billing-actions";
import { ConfirmButton } from "@/components/SubmitButton";
import { LicenceStatus, money, shortDate } from "@/app/platform/ui";

export const metadata: Metadata = { title: "Billing" };

export default function BillingPage({ searchParams }: PageProps<"/admin/billing">) {
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <Link href="/admin" className="text-sm text-ink-soft hover:text-ink">
        ← Admin panel
      </Link>
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Subscription</p>
          <h1 className="mt-1 font-serif text-3xl font-bold text-navy">Billing</h1>
          <p className="mt-1 text-ink-soft">Your subscription, invoices and payment method.</p>
        </div>
        <div className="ml-auto flex gap-2">
          <Link href="/pricing" className="btn btn-ghost">
            Plans & prices
          </Link>
          <Link href="/admin/licence" className="btn btn-ghost">
            Licence & devices
          </Link>
        </div>
      </div>
      <Suspense fallback={<div className="panel h-72 animate-pulse" />}>
        <Billing searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Billing({ searchParams }: { searchParams: PageProps<"/admin/billing">["searchParams"] }) {
  const session = await requireAdmin();
  if (!hasPermission(session, "billing.manage")) redirect("/admin");
  const paid = (await searchParams).paid === "1";
  const db = prisma();
  const [subs, payments] = await Promise.all([
    db.subscription.findMany({ where: { organizationId: session.organizationId }, orderBy: { createdAt: "desc" }, include: { plan: true } }),
    db.payment.findMany({ where: { organizationId: session.organizationId }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  const current = subs.find((s) => s.status !== "canceled");

  return (
    <div className="space-y-8">
      {paid && (
        <p className="panel p-4 text-sm font-medium text-ok">
          ✓ Thank you! Paddle is confirming your payment; your plan updates here within a minute or two (refresh the page).
        </p>
      )}
      {!paddleConfigured() && <p className="panel p-4 text-sm text-ink-soft">Online payments are not set up on this server yet.</p>}

      <section className="panel p-6">
        <h2 className="font-serif text-xl font-bold text-navy">Subscription</h2>
        {current ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-2xl font-bold text-navy">{current.plan.name}</p>
              <LicenceStatus status={current.status === "past_due" ? "suspended" : current.status === "trialing" ? "active" : current.status} />
              <span className="text-sm text-ink-soft">billed {current.interval === "year" ? "yearly" : "monthly"}</span>
            </div>
            <p className="text-sm">
              {current.cancelAtPeriodEnd
                ? `Ends on ${current.currentPeriodEnd ? shortDate(current.currentPeriodEnd) : "the end of the period"}. Your records are kept after that (read-only on the Free plan).`
                : current.currentPeriodEnd
                  ? `Renews on ${shortDate(current.currentPeriodEnd)}.`
                  : ""}
              {current.status === "past_due" && " The last payment failed: Paddle will retry. Please update your payment method."}
            </p>
            <div className="flex flex-wrap gap-2">
              <form action={openBillingPortal}>
                <button className="btn btn-primary">Payment method & invoices</button>
              </form>
              {!current.cancelAtPeriodEnd && (
                <form action={cancelSubscriptionAction.bind(null, current.id)}>
                  <ConfirmButton
                    message="Cancel the subscription? It stays active until the end of the paid period. Your records are never deleted."
                    className="btn btn-danger"
                  >
                    Cancel subscription
                  </ConfirmButton>
                </form>
              )}
            </div>
          </div>
        ) : (
          <p className="mt-2 text-sm text-ink-soft">
            No paid subscription. <Link href="/pricing" className="font-semibold text-navy underline">See plans</Link> or enter a licence key under{" "}
            <Link href="/admin/licence" className="font-semibold text-navy underline">Licence &amp; devices</Link>.
          </p>
        )}
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-line px-6 py-4">
          <h2 className="font-serif text-xl font-bold text-navy">Invoices</h2>
          <p className="text-sm text-ink-soft">Issued by Paddle (merchant of record), including tax where it applies.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-paper/60 text-left text-xs uppercase tracking-wider text-ink-soft">
              <tr>
                <th className="px-4 py-2">Date</th>
                <th className="px-4 py-2">Invoice</th>
                <th className="px-4 py-2">Amount</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2">{shortDate(p.paidAt ?? p.createdAt)}</td>
                  <td className="px-4 py-2 font-mono">{p.invoiceNumber ?? "—"}</td>
                  <td className="px-4 py-2">
                    {money(p.amountCents, p.currency)}
                    {p.refundedCents > 0 && <span className="block text-xs text-ink-soft">refunded {money(p.refundedCents, p.currency)}</span>}
                  </td>
                  <td className="px-4 py-2 capitalize">{p.status.replace("_", " ")}</td>
                  <td className="px-4 py-2 text-right">
                    <a href={`/api/billing/invoice/${p.id}`} target="_blank" rel="noopener" className="btn btn-ghost py-1! text-xs">
                      PDF
                    </a>
                  </td>
                </tr>
              ))}
              {!payments.length && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-ink-soft">
                    No invoices yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
