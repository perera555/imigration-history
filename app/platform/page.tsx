import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireSuperAdmin } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getEntitlement } from "@/lib/licensing";
import { setOrganizationStatusAction } from "@/lib/licence-actions";
import { ConfirmButton } from "@/components/SubmitButton";
import { CreateLicenceForm, CreateOrganizationForm } from "./forms";
import { LicenceStatus, money, shortDate } from "./ui";

export const metadata: Metadata = { title: "Platform" };

export default function PlatformPage() {
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Super-admin</p>
          <h1 className="mt-1 font-serif text-3xl font-bold text-navy">Platform & licences</h1>
          <p className="mt-1 text-ink-soft">Organisations, plans and licence keys for every customer of the platform.</p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Link href="/admin" className="btn btn-ghost">
            ← Admin panel
          </Link>
        </div>
      </div>
      <Suspense fallback={<div className="panel h-96 animate-pulse" />}>
        <Platform />
      </Suspense>
    </div>
  );
}

async function Platform() {
  const session = await requireSuperAdmin();
  const db = prisma();
  const [orgs, licences, plans, payments] = await Promise.all([
    db.organization.findMany({
      orderBy: { createdAt: "asc" },
      include: { _count: { select: { accounts: true, profiles: true } } },
    }),
    db.licence.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { plan: true, organization: { select: { name: true } }, _count: { select: { activations: { where: { revokedAt: null } } } } },
    }),
    db.plan.findMany({ orderBy: { sortOrder: "asc" } }),
    db.payment.aggregate({ _sum: { amountCents: true, refundedCents: true }, where: { status: { in: ["completed", "partially_refunded"] } } }),
  ]);
  const entitlements = new Map(await Promise.all(orgs.map(async (o) => [o.id, await getEntitlement(o.id)] as const)));
  const count = (s: string) => licences.filter((l) => l.status === s).length;
  const revenue = (payments._sum.amountCents ?? 0) - (payments._sum.refundedCents ?? 0);
  const orgOptions = orgs.map((o) => ({ value: o.id, label: `${o.name} (${o.kind})` }));

  const stats = [
    { label: "Organisations", value: orgs.length },
    { label: "Active licences", value: count("active") },
    { label: "Unused keys", value: count("unused") },
    { label: "Suspended / cancelled", value: count("suspended") + count("cancelled") },
    { label: "Revenue (Paddle, net)", value: money(revenue, "USD") },
  ];

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="panel px-4 py-3">
            <p className="text-2xl font-bold text-navy">{s.value}</p>
            <p className="text-sm text-ink-soft">{s.label}</p>
          </div>
        ))}
      </div>

      <section className="panel overflow-hidden">
        <div className="border-b border-line px-6 py-4">
          <h2 className="font-serif text-xl font-bold text-navy">Organisations</h2>
          <p className="text-sm text-ink-soft">Suspending blocks sign-in for that organisation only. Its data is never deleted.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-paper/60 text-left text-xs uppercase tracking-wider text-ink-soft">
              <tr>
                <th className="px-4 py-2">Name</th>
                <th className="px-4 py-2">Edition</th>
                <th className="px-4 py-2">Plan</th>
                <th className="px-4 py-2">Accounts</th>
                <th className="px-4 py-2">Travellers</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {orgs.map((o) => {
                const e = entitlements.get(o.id)!;
                const limit = (n: number, max: number | null) => `${n}${max === null ? "" : ` / ${max}`}`;
                return (
                  <tr key={o.id}>
                    <td className="px-4 py-2 font-semibold">
                      {o.name}
                      {o.id === session.organizationId && <span className="ml-2 rounded-full bg-gold/20 px-2 py-0.5 text-xs text-navy">Yours</span>}
                    </td>
                    <td className="px-4 py-2 capitalize">{o.kind}</td>
                    <td className="px-4 py-2">
                      {e.planName}
                      {e.state !== "active" && <span className="ml-1 text-xs text-danger">({e.state})</span>}
                      {e.expiresAt && <span className="block text-xs text-ink-soft">until {shortDate(e.expiresAt)}</span>}
                    </td>
                    <td className="px-4 py-2">{limit(o._count.accounts, e.limits.users)}</td>
                    <td className="px-4 py-2">{limit(o._count.profiles, e.limits.customers)}</td>
                    <td className="px-4 py-2">
                      <span className={o.status === "active" ? "text-ok" : "font-semibold text-danger"}>{o.status}</span>
                    </td>
                    <td className="px-4 py-2 text-right">
                      {o.id !== session.organizationId && (
                        <form action={setOrganizationStatusAction.bind(null, o.id, o.status === "active" ? "suspended" : "active")}>
                          <ConfirmButton
                            message={o.status === "active" ? `Suspend ${o.name}? Its people can't sign in until resumed. Nothing is deleted.` : `Resume ${o.name}?`}
                            className={o.status === "active" ? "btn btn-danger py-1! text-xs" : "btn btn-ghost py-1! text-xs"}
                          >
                            {o.status === "active" ? "Suspend" : "Resume"}
                          </ConfirmButton>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-line px-6 py-4">
          <h2 className="font-serif text-xl font-bold text-navy">Licences</h2>
          <p className="text-sm text-ink-soft">Open a licence to renew, suspend, cancel, transfer it or manage its devices.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-paper/60 text-left text-xs uppercase tracking-wider text-ink-soft">
              <tr>
                <th className="px-4 py-2">Key</th>
                <th className="px-4 py-2">Plan</th>
                <th className="px-4 py-2">Organisation</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Expires</th>
                <th className="px-4 py-2">Devices</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {licences.map((l) => (
                <tr key={l.id} className="hover:bg-paper/40">
                  <td className="px-4 py-2 font-mono">
                    <Link href={`/platform/licences/${l.id}`} className="font-semibold text-navy underline-offset-2 hover:underline">
                      …{l.keyHint}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{l.plan.name}</td>
                  <td className="px-4 py-2">{l.organization?.name ?? <span className="text-ink-soft">not activated</span>}</td>
                  <td className="px-4 py-2">
                    <LicenceStatus status={l.status} />
                  </td>
                  <td className="px-4 py-2">{l.expiresAt ? shortDate(l.expiresAt) : "never"}</td>
                  <td className="px-4 py-2">{l._count.activations}</td>
                </tr>
              ))}
              {!licences.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-ink-soft">
                    No licences yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel p-6 sm:p-8">
        <h2 className="font-serif text-xl font-bold text-navy">Create a licence</h2>
        <p className="mb-5 mt-1 text-sm text-ink-soft">
          For a customer who pays outside Paddle (bank transfer, reseller) or a complimentary licence. Paddle subscriptions create their licences automatically.
        </p>
        <CreateLicenceForm
          plans={plans.map((p) => ({ value: p.code, label: `${p.name} — ${money(p.priceMonthlyCents, p.currency)}/month` }))}
          organizations={orgOptions}
        />
      </section>

      <section className="panel p-6 sm:p-8">
        <h2 className="font-serif text-xl font-bold text-navy">Create an organisation</h2>
        <p className="mb-5 mt-1 text-sm text-ink-soft">A business or enterprise customer, with its owner account. Its data is kept separate from every other organisation.</p>
        <CreateOrganizationForm />
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-line px-6 py-4">
          <h2 className="font-serif text-xl font-bold text-navy">Plans</h2>
          <p className="text-sm text-ink-soft">Empty limit = unlimited. Prices are starting values; Paddle prices are linked when Paddle is set up.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-paper/60 text-left text-xs uppercase tracking-wider text-ink-soft">
              <tr>
                <th className="px-4 py-2">Plan</th>
                <th className="px-4 py-2">Monthly</th>
                <th className="px-4 py-2">Yearly</th>
                <th className="px-4 py-2">Accounts</th>
                <th className="px-4 py-2">Travellers</th>
                <th className="px-4 py-2">Devices</th>
                <th className="px-4 py-2">Paddle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {plans.map((p) => {
                const l = (p.limits ?? {}) as Record<string, number | null>;
                const show = (v: number | null | undefined) => (v === null || v === undefined ? "∞" : v);
                return (
                  <tr key={p.code}>
                    <td className="px-4 py-2 font-semibold">{p.name}</td>
                    <td className="px-4 py-2">{money(p.priceMonthlyCents, p.currency)}</td>
                    <td className="px-4 py-2">{money(p.priceYearlyCents, p.currency)}</td>
                    <td className="px-4 py-2">{show(l.users)}</td>
                    <td className="px-4 py-2">{show(l.customers)}</td>
                    <td className="px-4 py-2">{show(l.devices)}</td>
                    <td className="px-4 py-2">{p.paddlePriceMonthly ? "linked" : <span className="text-ink-soft">not linked</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
