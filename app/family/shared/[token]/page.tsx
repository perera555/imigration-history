import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { familyForShare, getFamilyMembers, getFamilyRecords } from "@/lib/family/data";
import {
  FamilyAlerts,
  FamilyCard,
  FamilyHistory,
  FamilyLatest,
  FamilyStats,
  FamilyStays,
  FamilyTogether,
  FamilyVisas,
} from "@/components/family/FamilyView";

export const metadata: Metadata = { title: "Shared family record", referrer: "no-referrer" };

/** View-only family page, opened with the family's secret share link. Nothing can be changed here. */
export default function SharedFamilyPage({ params }: PageProps<"/family/shared/[token]">) {
  return (
    <Suspense fallback={<div className="panel h-96 animate-pulse" />}>
      <Shared params={params} />
    </Suspense>
  );
}

async function Shared({ params }: { params: PageProps<"/family/shared/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  const family = await familyForShare(token);
  if (!family) {
    return (
      <div className="panel mx-auto max-w-lg space-y-3 p-8 text-center">
        <h1 className="font-serif text-2xl font-bold text-navy">This link doesn&apos;t work</h1>
        <p className="text-ink-soft">Sharing may have been turned off, or a new link was made. Ask the family for the current link.</p>
      </div>
    );
  }
  const members = await getFamilyMembers(family.id);
  const records = await getFamilyRecords(members);
  const q = `s=${encodeURIComponent(token)}`;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Shared family record</p>
          <h1 className="mt-1 font-serif text-3xl font-bold text-navy sm:text-4xl">{family.name}</h1>
          <p className="mt-1 text-ink-soft">View only. Shared by the family.</p>
        </div>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <a href={`/api/families/${family.id}/pdf?view=1&${q}`} target="_blank" rel="noopener" className="btn btn-ghost">
            View family PDF
          </a>
          <a href={`/api/families/${family.id}/pdf?${q}`} className="btn btn-ghost">
            Download family PDF
          </a>
          <a href={`/api/families/${family.id}/download?${q}`} className="btn btn-gold">
            Download everything (ZIP)
          </a>
        </div>
      </div>

      <div className="space-y-3">
        <FamilyCard familyId={family.id} name={family.name} members={members} link={false} />
        <FamilyStats records={records} />
      </div>
      <FamilyAlerts records={records} />
      <FamilyLatest records={records} />
      <FamilyTogether records={records} />
      <FamilyHistory records={records} />
      <FamilyVisas records={records} />
      <FamilyStays records={records} />
    </div>
  );
}
