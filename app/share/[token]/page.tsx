import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getProfile, getStays, getTrips, getVisas, travelStats } from "@/lib/data";
import { profileIdForShare, shareQuery } from "@/lib/share";
import { TravelCard } from "@/components/TravelCard";
import { HistoryTable, StatsBar } from "@/components/HistoryTable";
import { VisaList } from "@/components/VisaList";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { ProfileSkeleton } from "@/components/ProfileDetail";
import { TravelInsights } from "@/components/TravelInsights";
import { LatestHistory } from "@/components/LatestHistory";

export const metadata: Metadata = { title: "Shared travel record", referrer: "no-referrer" };

/** Read-only view of one record and all its documents, opened with the customer's secret share link. */
export default function SharePage({ params }: PageProps<"/share/[token]">) {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <Shared params={params} />
    </Suspense>
  );
}

async function Shared({ params }: { params: PageProps<"/share/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  const profileId = await profileIdForShare(token);
  if (!profileId) notFound();
  const [profile, trips, visas, stays] = await Promise.all([getProfile(profileId), getTrips(profileId), getVisas(profileId), getStays(profileId)]);
  if (!profile) notFound();
  const pdf = `/api/profiles/${profileId}/pdf`;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Shared travel record</p>
          <h1 className="mt-1 font-serif text-3xl font-bold text-navy">{profile.fullName}</h1>
          <p className="mt-1 text-ink-soft">View only. Shared by the record&apos;s owner.</p>
        </div>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <a href={`${pdf}?view=1&${shareQuery(token)}`} target="_blank" rel="noopener" className="btn btn-ghost">
            View full PDF
          </a>
          <a href={`${pdf}?${shareQuery(token)}`} className="btn btn-ghost">
            Download full PDF
          </a>
          <a href={`/api/share/${token}/download`} className="btn btn-gold">
            Download everything (ZIP)
          </a>
        </div>
      </div>

      <div className="space-y-3">
        <TravelCard profile={profile} />
        <StatsBar stats={travelStats(trips)} />
      </div>

      <LatestHistory trips={trips} />

      {/* Expiry alerts, timeline by year and countries visited */}
      <TravelInsights profile={profile} trips={trips} visas={visas} />

      <section className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Travel record</p>
          <h2 className="mt-1 font-serif text-2xl font-bold text-navy">Previous immigration history</h2>
        </div>
        <HistoryTable trips={trips} stays={stays} />
      </section>

      <VisaList profileId={profileId} holder={profile} visas={visas} trips={trips} stays={stays} />

      <DocumentsPanel profileId={profileId} share={token} />
    </div>
  );
}
