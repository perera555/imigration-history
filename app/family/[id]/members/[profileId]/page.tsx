import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { connection } from "next/server";
import { canAccessProfile, getSession } from "@/lib/session";
import {
  boardingTrips,
  getBoardingPasses,
  getPassportDocuments,
  getPassportPages,
  getProfile,
  getStays,
  getTrips,
  getVisas,
  travelStats,
  visitStays,
} from "@/lib/data";
import { familyAccess, getFamily, getFamilyMembers } from "@/lib/family/data";
import { TravelCard } from "@/components/TravelCard";
import { HistoryTable, StatsBar } from "@/components/HistoryTable";
import { LatestHistory } from "@/components/LatestHistory";
import { ProfileEditor } from "@/components/ProfileEditor";
import { PassportPagesSection } from "@/components/PassportPagesSection";
import { StaySection } from "@/components/StaySection";
import { VisaList } from "@/components/VisaList";
import { BoardingPassSection } from "@/components/BoardingPassSection";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { PdfButtons } from "@/components/PdfButtons";
import { LiveRefresh } from "@/components/LiveRefresh";

export const metadata: Metadata = { title: "Family member" };

/**
 * A family member's own single record, opened from the family. The same sections as "My account", so trips,
 * visas, hotels and documents are added exactly the same way. Members with their own account are view only here.
 */
export default function FamilyMemberPage({ params }: PageProps<"/family/[id]/members/[profileId]">) {
  return (
    <Suspense fallback={<div className="panel h-96 animate-pulse" />}>
      <Member params={params} />
    </Suspense>
  );
}

async function Member({ params }: { params: PageProps<"/family/[id]/members/[profileId]">["params"] }) {
  await connection();
  const { id, profileId } = await params;
  const [session, family] = await Promise.all([getSession(), getFamily(id)]);
  const access = await familyAccess(session, family);
  if (!session || !family || !access.view) notFound();
  const member = (await getFamilyMembers(id)).find((m) => m.profileId === profileId);
  if (!member) notFound();
  const editable = await canAccessProfile(session, profileId, "write");
  const documents = await canAccessProfile(session, profileId, "documents");

  const [profile, trips, visas, stays] = await Promise.all([getProfile(profileId), getTrips(profileId), getVisas(profileId), getStays(profileId)]);
  if (!profile) notFound();

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <Link href={`/family/${id}`} className="text-sm font-medium text-ink-soft hover:text-navy">
            ← {family.name}
          </Link>
          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.25em] text-gold">{member.relationship}</p>
          <h1 className="mt-1 font-serif text-3xl font-bold text-navy">{profile.fullName}</h1>
          {!editable && (
            <p className="mt-1 text-sm text-ink-soft">
              {member.hasOwnAccount ? "View only: this person keeps their own record up to date from their own account." : "View only."}
            </p>
          )}
        </div>
        {documents && (
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <PdfButtons profileId={profileId} />
          </div>
        )}
      </div>

      <section className="space-y-3">
        <TravelCard profile={profile} />
        <StatsBar stats={travelStats(trips)} />
      </section>
      <LatestHistory trips={trips} />

      {editable ? <Editor profileId={profileId} canDocuments={documents} /> : null}

      <section className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Immigration record</p>
          <h2 className="mt-1 font-serif text-2xl font-bold text-navy">Previous immigration history</h2>
        </div>
        <HistoryTable trips={trips} stays={stays} />
      </section>
      {!editable && <VisaList profileId={profileId} holder={profile} visas={visas} trips={trips} stays={stays} />}
    </div>
  );
}

/** The editing sections, the same components as the account page. */
async function Editor({ profileId, canDocuments }: { profileId: string; canDocuments: boolean }) {
  const [profile, trips, visas, stays, passes, pages, docs] = await Promise.all([
    getProfile(profileId),
    getTrips(profileId),
    getVisas(profileId),
    getStays(profileId),
    getBoardingPasses(profileId),
    getPassportPages(profileId),
    getPassportDocuments(profileId),
  ]);
  if (!profile) return null;
  return (
    <>
      <LiveRefresh profileId={profileId} />
      <ProfileEditor profile={profile} trips={trips} visas={visas} stays={visitStays(stays)} canDelete={false} />
      <PassportPagesSection profileId={profileId} current={profile.passportNumber} previous={profile.previousPassports} pages={pages} documents={docs} canDelete={false} />
      <StaySection profileId={profileId} stays={stays} trips={boardingTrips(trips)} canDelete={false} />
      <VisaList profileId={profileId} holder={profile} visas={visas} trips={trips} stays={stays} canViewDocument={canDocuments} canDelete emptyHint="No visas yet. Add one above." />
      <BoardingPassSection profileId={profileId} holder={profile.fullName} passes={passes} trips={boardingTrips(trips)} canDelete={false} />
      {canDocuments && <DocumentsPanel profileId={profileId} />}
    </>
  );
}
