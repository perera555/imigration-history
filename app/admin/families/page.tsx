import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { hasPermission, requireAdmin } from "@/lib/session";
import { listFamilies } from "@/lib/family/data";
import { FamilyList } from "@/components/family/FamilyList";

export const metadata: Metadata = { title: "Families" };

/** Admin panel: the organisation's families. Staff need customers.read to see them and customers.write to change them. */
export default function AdminFamiliesPage({ searchParams }: PageProps<"/admin/families">) {
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <Link href="/admin" className="text-sm font-medium text-ink-soft hover:text-navy">
            ← Admin panel
          </Link>
          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.25em] text-gold">Admin panel</p>
          <h1 className="mt-1 font-serif text-3xl font-bold text-navy">Families</h1>
          <p className="mt-1 max-w-2xl text-ink-soft">
            Group your customers&apos; records into families (father, mother, children…). Add any record of your organisation,
            add new people, or send an invite link to someone who has their own account. Records are never changed by a family.
          </p>
        </div>
      </div>
      <Suspense fallback={<div className="panel h-48 animate-pulse" />}>
        <Families searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Families({ searchParams }: { searchParams: PageProps<"/admin/families">["searchParams"] }) {
  await connection();
  const session = await requireAdmin();
  if (!hasPermission(session, "customers.read")) {
    return <p className="panel p-6 text-ink-soft">You don&apos;t have permission to see customers&apos; families. Ask an owner or admin.</p>;
  }
  const raw = (await searchParams).q;
  const query = (Array.isArray(raw) ? raw[0] : raw ?? "").trim().slice(0, 80);
  const families = await listFamilies(session, query);
  return <FamilyList query={query} action="/admin/families" families={families} customer={false} canCreate={hasPermission(session, "customers.write")} />;
}
