import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireOrgAdmin } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { dateTime } from "@/app/platform/ui";

export const metadata: Metadata = { title: "Audit log" };

export default function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  return (
    <div className="space-y-8">
      <Link href="/admin" className="text-sm text-ink-soft hover:text-ink">
        ← Admin panel
      </Link>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Security</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-navy">Audit log</h1>
        <p className="mt-1 text-ink-soft">Sign-ins, password and security changes, deletions, licence and payment events.</p>
      </div>
      <Suspense fallback={<div className="panel h-72 animate-pulse" />}>
        <Log searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Log({ searchParams }: { searchParams: PageProps<"/admin/audit">["searchParams"] }) {
  const session = await requireOrgAdmin();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  // The platform operator can look across every organisation; everyone else sees only their own.
  const everything = session.isSuperAdmin && sp.scope === "all";
  const rows = await prisma().auditLog.findMany({
    where: {
      ...(everything ? {} : { organizationId: session.organizationId }),
      ...(q ? { OR: [{ action: { contains: q, mode: "insensitive" } }, { actorEmail: { contains: q, mode: "insensitive" } }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 300,
    include: { organization: { select: { name: true } } },
  });
  return (
    <div className="space-y-4">
      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} className="field max-w-xs" placeholder="Filter: login, password, licence, an email…" />
        {session.isSuperAdmin && (
          <select name="scope" defaultValue={everything ? "all" : ""} className="field max-w-56">
            <option value="">This organisation</option>
            <option value="all">All organisations</option>
          </select>
        )}
        <button className="btn btn-ghost">Filter</button>
      </form>
      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-paper/60 text-left text-xs uppercase tracking-wider text-ink-soft">
            <tr>
              <th className="px-4 py-2">When</th>
              <th className="px-4 py-2">Who</th>
              <th className="px-4 py-2">What</th>
              {everything && <th className="px-4 py-2">Organisation</th>}
              <th className="px-4 py-2">From</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap px-4 py-2 text-ink-soft">{dateTime(r.createdAt)}</td>
                <td className="px-4 py-2">{r.actorEmail || "system"}</td>
                <td className="px-4 py-2 font-medium">
                  {r.action.replace(/[._]/g, " ")}
                  {r.targetType && <span className="ml-1 text-xs text-ink-soft">({r.targetType})</span>}
                </td>
                {everything && <td className="px-4 py-2">{r.organization?.name ?? "—"}</td>}
                <td className="px-4 py-2 font-mono text-xs text-ink-soft">{r.ip ?? ""}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-ink-soft">
                  Nothing recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
