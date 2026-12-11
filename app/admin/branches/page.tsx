import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { hasPermission, requireAdmin } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getEntitlement } from "@/lib/licensing";
import { deleteBranch } from "@/lib/branch-actions";
import { ConfirmButton } from "@/components/SubmitButton";
import { AccountBranchSelect, AddBranchForm } from "./forms";

export const metadata: Metadata = { title: "Branches" };

export default function BranchesPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <Link href="/admin" className="text-sm text-ink-soft hover:text-ink">
        ← Admin panel
      </Link>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Organisation</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-navy">Branches</h1>
        <p className="mt-1 text-ink-soft">Offices or teams in your organisation, and which staff work in each.</p>
      </div>
      <Suspense fallback={<div className="panel h-72 animate-pulse" />}>
        <Branches />
      </Suspense>
    </div>
  );
}

async function Branches() {
  const session = await requireAdmin();
  if (!hasPermission(session, "settings.manage")) redirect("/admin");
  const orgId = session.organizationId;
  const [entitlement, branches, staff] = await Promise.all([
    getEntitlement(orgId),
    prisma().branch.findMany({
      where: { organizationId: orgId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, _count: { select: { accounts: true, profiles: true } } },
    }),
    prisma().admins.findMany({
      where: { organization_id: orgId, role: "admin" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true, org_role: true, branch_id: true },
    }),
  ]);
  const allowed = entitlement.features.includes("branches") || entitlement.limits.branches !== 0;
  const max = entitlement.limits.branches;
  const options = branches.map((b) => ({ id: b.id, name: b.name }));

  return (
    <>
      <section className="panel space-y-5 p-6">
        <p className="text-sm text-ink-soft">
          {allowed ? `${branches.length} of ${max ?? "unlimited"} branches used on your ${entitlement.planName} plan.` : `Branches are part of the Business and Enterprise plans (you are on ${entitlement.planName}).`}
        </p>
        {allowed && <AddBranchForm />}
        {branches.length > 0 && (
          <table className="w-full text-sm">
            <thead className="text-left text-ink-soft">
              <tr>
                <th className="py-1">Branch</th>
                <th>Staff</th>
                <th>Customers</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {branches.map((b) => (
                <tr key={b.id} className="border-t border-line" data-branch={b.name}>
                  <td className="py-2 font-medium">{b.name}</td>
                  <td>{b._count.accounts}</td>
                  <td>{b._count.profiles}</td>
                  <td className="text-right">
                    <form action={deleteBranch.bind(null, b.id)}>
                      <ConfirmButton message={`Remove the branch “${b.name}”? Its staff and customers are kept, just without a branch.`} className="btn btn-ghost text-danger">
                        Remove
                      </ConfirmButton>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {branches.length > 0 && (
        <section className="panel p-6">
          <h2 className="font-serif text-xl font-bold text-navy">Staff</h2>
          <ul className="mt-3 divide-y divide-line">
            {staff.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2" data-account={a.email}>
                <span>
                  <span className="font-medium">{a.name}</span> <span className="text-sm text-ink-soft">{a.email} · {a.org_role}</span>
                </span>
                <AccountBranchSelect accountId={a.id} branchId={a.branch_id} branches={options} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
