import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { hasPermission, requireAdmin } from "@/lib/session";
import { businessReport } from "@/lib/reports";
import { countryName } from "@/lib/countries";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  return (
    <div className="space-y-8">
      <Link href="/admin" className="text-sm text-ink-soft hover:text-ink">
        ← Admin panel
      </Link>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Organisation</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-navy">Reports</h1>
        <p className="mt-1 text-ink-soft">Your customers, travel and documents that need attention soon.</p>
      </div>
      <Suspense fallback={<div className="panel h-96 animate-pulse" />}>
        <Reports searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Reports({ searchParams }: { searchParams: PageProps<"/admin/reports">["searchParams"] }) {
  const session = await requireAdmin();
  if (!hasPermission(session, "reports.read")) redirect("/admin");
  const param = (await searchParams).branch;
  const selected = typeof param === "string" ? param : "";
  const branches = await prisma().branch.findMany({ where: { organizationId: session.organizationId }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const r = await businessReport(session.organizationId, 90, selected || undefined);
  const peak = Math.max(1, ...r.perMonth.map((m) => m.trips));
  return (
    <>
      {branches.length > 0 && (
        <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filter by branch">
          {[{ id: "", name: "All branches" }, ...branches, { id: "none", name: "No branch" }].map((b) => (
            <Link key={b.id} href={b.id ? `/admin/reports?branch=${b.id}` : "/admin/reports"} className={`btn ${selected === b.id ? "btn-primary" : "btn-ghost"}`}>
              {b.name}
            </Link>
          ))}
        </nav>
      )}
      <section className="grid gap-4 sm:grid-cols-4">
        {[
          ["Customers", r.customers],
          ["Trips", r.trips],
          ["Visas", r.visas],
          ["Countries", r.countries],
        ].map(([label, value]) => (
          <div key={label} className="panel p-5">
            <p className="text-sm text-ink-soft">{label}</p>
            <p className="mt-1 text-3xl font-bold text-navy" data-stat={label}>
              {value}
            </p>
          </div>
        ))}
      </section>

      <section className="panel p-6">
        <h2 className="font-serif text-xl font-bold text-navy">Expiring in the next 90 days</h2>
        {r.expiring.length === 0 ? (
          <p className="mt-2 text-ink-soft">Nothing expires in the next 90 days.</p>
        ) : (
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-ink-soft">
              <tr>
                <th className="py-1">Customer</th>
                <th>Document</th>
                <th>Expires</th>
              </tr>
            </thead>
            <tbody>
              {r.expiring.map((e, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="py-2">
                    <Link href={`/admin/profiles/${e.profileId}`} className="font-medium hover:underline">
                      {e.fullName}
                    </Link>
                  </td>
                  <td>{e.what}</td>
                  <td className="font-medium text-danger">{e.date}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel p-6">
          <h2 className="font-serif text-xl font-bold text-navy">Trips per month</h2>
          <ul className="mt-3 space-y-1.5 text-sm">
            {r.perMonth.map((m) => (
              <li key={m.month} className="flex items-center gap-3">
                <span className="w-16 shrink-0 text-ink-soft">{m.month}</span>
                <span className="h-3 rounded bg-navy" style={{ width: `${(m.trips / peak) * 100}%`, minWidth: m.trips ? 4 : 0 }} />
                <span className="font-medium">{m.trips}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel p-6">
          <h2 className="font-serif text-xl font-bold text-navy">Top countries</h2>
          {r.topCountries.length === 0 ? (
            <p className="mt-2 text-ink-soft">No trips yet.</p>
          ) : (
            <ol className="mt-3 space-y-1.5 text-sm">
              {r.topCountries.map((c) => (
                <li key={c.countryCode} className="flex justify-between border-b border-line py-1">
                  <span>{countryName(c.countryCode)}</span>
                  <span className="font-medium">{c.trips}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}
