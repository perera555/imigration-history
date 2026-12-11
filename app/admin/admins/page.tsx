import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { requireOrgAdmin } from "@/lib/session";
import { deleteAdmin, setAdminPassword } from "@/lib/actions";
import { ConfirmButton } from "@/components/SubmitButton";
import { AddAdminForm, PasswordForm, PermissionsForm } from "./forms";

export const metadata: Metadata = { title: "Admins & users" };

export default function AdminsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <Link href="/admin" className="text-sm text-ink-soft hover:text-ink">
        ← Admin panel
      </Link>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Access</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-navy">Admins & users</h1>
        <p className="mt-1 text-ink-soft">Admins manage every record. Users sign up themselves and manage only their own record.</p>
      </div>
      <Suspense fallback={<div className="panel h-48 animate-pulse" />}>
        <AdminList />
      </Suspense>
      <section className="panel p-6 sm:p-8">
        <h2 className="font-serif text-xl font-bold text-navy">Create an account</h2>
        <p className="mb-5 mt-1 text-sm text-ink-soft">
          A <b>user</b> gets their own empty travel record and manages only that. An <b>admin</b> manages every record.
        </p>
        <AddAdminForm />
      </section>
    </div>
  );
}

async function AdminList() {
  const session = await requireOrgAdmin();
  const sql = await getDb();
  const admins = await sql<{ id: string; email: string; name: string; role: string; orgRole: string; permissions: string[]; profileId: string | null; createdAt: Date }[]>`
    select id, email, name, role, org_role, permissions, profile_id, created_at from admins
    where organization_id = ${session.organizationId} order by role, created_at`;

  return (
    <div className="panel divide-y divide-line">
      {admins.map((a) => {
        const isMe = a.id === session.adminId;
        return (
          <div key={a.id} className="space-y-3 px-5 py-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="grid size-10 place-items-center rounded-full bg-navy font-semibold text-gold-soft">
                {(a.name || a.email).charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {a.name || "Account"}{" "}<span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${a.role === "admin" ? "bg-navy text-gold-soft" : "bg-paper-2 text-ink-soft"}`}>{a.orgRole === "owner" ? "Owner" : a.orgRole === "employee" ? "Employee" : a.role === "admin" ? "Admin" : "User"}</span>{isMe && <span className="ml-1 rounded-full bg-gold/20 px-2 py-0.5 text-xs text-navy">You</span>}
                </p>
                <p className="truncate text-sm text-ink-soft">{a.email}</p>
              </div>
              {a.profileId && (<Link href={`/profiles/${a.profileId}`} className="btn btn-ghost py-1.5!">View record</Link>)}{!isMe && (a.role !== "admin" || admins.filter((x) => x.role === "admin").length > 1) && (
                <form action={deleteAdmin.bind(null, a.id)}>
                  <ConfirmButton message={`Remove the account ${a.email}? (Their travel record is kept.)`} className="btn btn-danger py-1.5!">
                    Remove
                  </ConfirmButton>
                </form>
              )}
            </div>
            {a.orgRole === "employee" && (
              <details className="group rounded-xl bg-paper/60 px-4 py-2 text-sm">
                <summary className="cursor-pointer font-medium text-navy-2">Permissions ({a.permissions.length})</summary>
                <div className="pt-3">
                  <PermissionsForm accountId={a.id} current={a.permissions} />
                </div>
              </details>
            )}
            <details className="group rounded-xl bg-paper/60 px-4 py-2 text-sm">
              <summary className="cursor-pointer font-medium text-navy-2">
                {isMe ? "Change my password" : "Reset this account's password"}
              </summary>
              <div className="pt-3">
                <PasswordForm action={setAdminPassword.bind(null, a.id)} />
              </div>
            </details>
          </div>
        );
      })}
    </div>
  );
}
