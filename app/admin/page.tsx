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
import { getBranding } from "@/lib/branding";

export const metadata: Metadata = { title: "Admin" };

export default function AdminPage() {
  return (
    <div className="space-y-8">
      <AppUpdatePanel />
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
      <Suspense fallback={<div className="panel h-48 animate-pulse" />}>
        <ProfileTable />
      </Suspense>
    </div>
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

async function ProfileTable() {
  const session = await requireAdmin();
  // Employees without "see customers" get an empty list.
  const profiles = hasPermission(session, "customers.read") ? await listProfiles(session.organizationId) : [];
  if (!profiles.length) {
    return <div className="panel p-10 text-center text-ink-soft">No profiles yet — create one to get started.</div>;
  }
  return (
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
          <div className="flex flex-wrap gap-2">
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
  );
}
