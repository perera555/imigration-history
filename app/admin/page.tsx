import { Suspense } from "react";
import Link from "next/link";
import { hasPermission, requireAdmin } from "@/lib/session";
import type { Metadata } from "next";
import { listProfiles } from "@/lib/data";
import { deleteProfile, logout } from "@/lib/actions";
import { ConfirmButton } from "@/components/SubmitButton";
import { UpdateButton } from "@/components/UpdateButton";
import { AppUpdatePanel } from "@/components/AppUpdatePanel";
import { OrgBadge } from "@/components/OrgBadge";
import { LegalAcceptBanner } from "@/components/LegalAcceptBanner";
import { getBranding } from "@/lib/branding";
import { prisma } from "@/lib/prisma";
import { businessReport } from "@/lib/reports";
import { getEntitlement } from "@/lib/licensing";
import { ProfileBranchSelect } from "./branches/forms";

export const metadata: Metadata = { title: "Admin" };

export default function AdminPage({ searchParams }: PageProps<"/admin">) {
  return (
    <div className="space-y-8">
      <AppUpdatePanel />
      <Suspense fallback={null}>
        <LegalAcceptBanner />
      </Suspense>
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <Suspense fallback={null}>
            <OrgName />
          </Suspense>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Admin panel</p>
          <h1 className="mt-1 font-serif text-3xl font-bold text-navy">Manage records</h1>
          <p className="mt-1 text-ink-soft">Add travellers, update personal details and enter trips manually.</p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Link href="/admin/guide" className="btn btn-ghost">
            How to use
          </Link>
          <Link href="/admin/admins" className="btn btn-ghost">
            Admins & users
          </Link>
          <Link href="/admin/families" className="btn btn-ghost">
            Families
          </Link>
          <Suspense fallback={null}>
            <OwnerLinks />
          </Suspense>
          <Link href="/admin/import" className="btn btn-primary">
            + New travel record
          </Link>
          <form action={logout}>
            <button className="btn btn-danger">Sign out</button>
          </form>
        </div>
      </div>
      <Suspense fallback={<div className="panel h-32 animate-pulse" />}>
        <Overview />
      </Suspense>
      <Suspense fallback={<div className="panel h-48 animate-pulse" />}>
        <ProfileTable searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** Dashboard overview: totals, documents expiring in the next 90 days and the licence. */
async function Overview() {
  const session = await requireAdmin();
  if (!hasPermission(session, "customers.read")) return null;
  const [r, ent] = await Promise.all([businessReport(session.organizationId, 90), getEntitlement(session.organizationId)]);
  const cards = [
    { label: "Travellers", value: r.customers, icon: "👤" },
    { label: "Trips", value: r.trips, icon: "✈️" },
    { label: "Countries", value: r.countries, icon: "🌍" },
    { label: "Visas", value: r.visas, icon: "🛂" },
    { label: "Expiring in 90 days", value: r.expiring.length, icon: "⏰", warn: r.expiring.length > 0 },
  ];
  const licence =
    ent.state === "active"
      ? `${ent.planName} — active${ent.expiresAt ? ` until ${ent.expiresAt.toISOString().slice(0, 10)}` : ""}`
      : ent.state === "free"
        ? `${ent.planName} (free)`
        : `${ent.planName} — ${ent.state} (records are read-only, nothing is deleted)`;
  return (
    <section className="space-y-4" aria-label="Overview" data-overview>
      <h2 className="font-serif text-xl font-bold text-navy">Overview</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {cards.map((c) => (
          <div key={c.label} className={`panel p-4 ${c.warn ? "border-amber-300 bg-amber-50" : ""}`} data-stat={c.label}>
            <p className="text-sm text-ink-soft">
              {c.icon} {c.label}
            </p>
            <p className={`mt-1 text-3xl font-bold ${c.warn ? "text-amber-900" : "text-navy"}`}>{c.value}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <div className="panel p-4 lg:col-span-2">
          <p className="font-semibold">⏰ Passports & visas expiring soon</p>
          {r.expiring.length ? (
            <ul className="mt-2 divide-y divide-line text-sm">
              {r.expiring.slice(0, 5).map((e) => (
                <li key={`${e.profileId}-${e.what}-${e.date}`} className="flex gap-3 py-2">
                  <Link href={`/profiles/${e.profileId}`} className="font-medium underline-offset-2 hover:underline">
                    {e.fullName}
                  </Link>
                  <span className="text-ink-soft">{e.what}</span>
                  <span className="ml-auto font-mono">{e.date}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-ink-soft">Nothing expires in the next 90 days. ✅</p>
          )}
        </div>
        <div className="panel p-4">
          <p className="font-semibold">🔐 Licence</p>
          <p className="mt-2 text-sm">{licence}</p>
          {hasPermission(session, "reports.read") && (
            <Link href="/admin/reports" className="btn btn-ghost mt-3">
              📊 Full reports
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

/** The organisation's logo and name, when it has branding. */
async function OrgName() {
  const session = await requireAdmin();
  const b = await getBranding(session.organizationId);
  if (!b || (!b.logoUrl && b.displayName === "My Family")) return null;
  return (
    <div className="mb-2">
      <OrgBadge branding={b} />
    </div>
  );
}

/** Licence for owners / admins; platform and whole-database backups for the super-admin only. */
async function OwnerLinks() {
  const session = await requireAdmin();
  return (
    <>
      {(session.orgRole === "owner" || session.orgRole === "admin") && (
        <>
          <Link href="/admin/licence" className="btn btn-ghost">
            🔐 Licence
          </Link>
          <Link href="/admin/billing" className="btn btn-ghost">
            💳 Billing
          </Link>
        </>
      )}
      {hasPermission(session, "reports.read") && (
        <Link href="/admin/reports" className="btn btn-ghost">
          📊 Reports
        </Link>
      )}
      {hasPermission(session, "settings.manage") && (
        <>
          <Link href="/admin/branches" className="btn btn-ghost">
            🏬 Branches
          </Link>
          <Link href="/admin/api-keys" className="btn btn-ghost">
            🔑 API keys
          </Link>
          <Link href="/admin/settings" className="btn btn-ghost">
            ⚙️ Settings
          </Link>
        </>
      )}
      {session.isSuperAdmin && (
        <>
          <Link href="/platform" className="btn btn-ghost">
            🏢 Platform
          </Link>
          <Link href="/admin/recovery" className="btn btn-ghost">
            🛟 Backup & recovery
          </Link>
        </>
      )}
    </>
  );
}

async function ProfileTable({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  const session = await requireAdmin();
  const branchParam = (await searchParams).branch;
  const selected = typeof branchParam === "string" ? branchParam : "";
  const branches = await prisma().branch.findMany({ where: { organizationId: session.organizationId }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  // Employees without "see customers" get an empty list.
  const profiles = hasPermission(session, "customers.read") ? await listProfiles(session.organizationId, selected || undefined) : [];
  const canAssign = branches.length > 0 && hasPermission(session, "customers.write");
  const filter = branches.length > 0 && (
    <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filter by branch">
      {[{ id: "", name: "All branches" }, ...branches, { id: "none", name: "No branch" }].map((b) => (
        <Link key={b.id} href={b.id ? `/admin?branch=${b.id}` : "/admin"} className={`btn ${selected === b.id ? "btn-primary" : "btn-ghost"}`} data-branch-filter={b.name}>
          {b.name}
        </Link>
      ))}
    </nav>
  );
  if (!profiles.length) {
    return (
      <div className="space-y-4">
        {filter}
        <div className="panel p-10 text-center text-ink-soft">{selected ? "No travellers in this branch." : "No profiles yet — create one to get started."}</div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
    {filter}
    <div className="panel divide-y divide-line">
      {profiles.map((p) => (
        <div key={p.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
          <div className="h-14 w-11 shrink-0 overflow-hidden rounded-lg bg-paper-2">
            {p.photo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.photo} alt="" className="size-full object-cover" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{p.fullName}</p>
            <p className="text-sm text-ink-soft">
              <span className="font-mono">{p.passportNumber ?? "No passport"}</span> · {p.tripCount} trips ·{" "}
              {p.countryCount} countries
            </p>
          </div>
          <div className="flex flex-wrap gap-2" data-profile={p.fullName}>
            {canAssign && <ProfileBranchSelect profileId={p.id} branchId={p.branchId} branches={branches} />}
            <Link href={`/profiles/${p.id}`} className="btn btn-ghost">
              View
            </Link>
            <Link href={`/admin/profiles/${p.id}/visas`} className="btn btn-ghost">
              🛂 Visas
            </Link>
            <a href={`/api/profiles/${p.id}/pdf?view=1`} target="_blank" rel="noopener" className="btn btn-ghost">
              View PDF
            </a>
            <Link href={`/admin/profiles/${p.id}`} className="btn btn-ghost">
              Open
            </Link>
            <UpdateButton profileId={p.id} />
            <form action={deleteProfile.bind(null, p.id)}>
              <ConfirmButton message={`Delete ${p.fullName} and all trips? (You can get it back later from Backup & recovery.)`}>Delete</ConfirmButton>
            </form>
          </div>
        </div>
      ))}
    </div>
    </div>
  );
}
