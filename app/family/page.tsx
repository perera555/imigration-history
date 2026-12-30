import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { hasPermission, requireAuth } from "@/lib/session";
import { listFamilies } from "@/lib/family/data";
import { FamilyList } from "@/components/family/FamilyList";

export const metadata: Metadata = { title: "Family" };

export default function FamiliesPage({ searchParams }: PageProps<"/family">) {
  return (
    <div className="space-y-8">
      <section>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Family</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-navy sm:text-4xl">Family immigration</h1>
        <p className="mt-2 max-w-2xl text-ink-soft">
          Group your family&apos;s records (father, mother, children…) to see everyone&apos;s travel card, trips, visas and
          hotels in one place. Each person keeps their own record, exactly as it is.
        </p>
      </section>
      <Suspense fallback={<div className="panel h-48 animate-pulse" />}>
        <Families searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Families({ searchParams }: { searchParams: PageProps<"/family">["searchParams"] }) {
  await connection();
  const session = await requireAuth();
  const raw = (await searchParams).q;
  const query = (Array.isArray(raw) ? raw[0] : raw ?? "").trim().slice(0, 80);
  const families = await listFamilies(session, query);
  const customer = session.role !== "admin";
  return <FamilyList query={query} action="/family" families={families} customer={customer} canCreate={customer || hasPermission(session, "customers.write")} />;
}
