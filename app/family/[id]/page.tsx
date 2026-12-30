import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getSession } from "@/lib/session";
import { addableRecords, familyAccess, getFamily, getFamilyMembers, getFamilyRecords } from "@/lib/family/data";
import { deleteFamily, leaveFamily, moveMember, removeMember, setRelationship } from "@/lib/family/actions";
import { RELATIONSHIPS } from "@/lib/family/relationships";
import { ConfirmButton, SubmitButton } from "@/components/SubmitButton";
import { AddMemberPanel, FamilyShareLinkPanel, InviteLinkPanel, RenameFamilyForm } from "@/components/family/FamilyForms";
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

export const metadata: Metadata = { title: "Family" };

export default function FamilyPage({ params }: PageProps<"/family/[id]">) {
  return (
    <Suspense fallback={<div className="panel h-96 animate-pulse" />}>
      <Family params={params} />
    </Suspense>
  );
}

const JUMP = [
  ["#members", "Members"],
  ["#latest", "Latest"],
  ["#together", "Together"],
  ["#history", "All trips"],
  ["#visas", "Visas"],
  ["#hotels", "Hotels"],
] as const;

async function Family({ params }: { params: PageProps<"/family/[id]">["params"] }) {
  await connection();
  const { id } = await params;
  const [session, family] = await Promise.all([getSession(), getFamily(id)]);
  const access = await familyAccess(session, family);
  if (!session || !family || !access.view) notFound();
  const members = await getFamilyMembers(id);
  const [records, addable] = await Promise.all([getFamilyRecords(members), access.manage ? addableRecords(session, id) : Promise.resolve([])]);
  const staff = session.role === "admin";
  const back = staff ? "/admin/families" : "/family";
  const amMember = !!session.profileId && members.some((m) => m.profileId === session.profileId);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <Link href={back} className="text-sm font-medium text-ink-soft hover:text-navy">
            ← All families
          </Link>
          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.25em] text-gold">Family</p>
          <h1 className="mt-1 font-serif text-3xl font-bold text-navy sm:text-4xl">{family.name}</h1>
        </div>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <a href={`/api/families/${id}/pdf?view=1`} target="_blank" rel="noopener" className="btn btn-ghost">
            View family PDF
          </a>
          <a href={`/api/families/${id}/pdf`} className="btn btn-ghost">
            Download family PDF
          </a>
          <a href={`/api/families/${id}/download`} className="btn btn-ghost">
            Download all (ZIP)
          </a>
          {access.manage && (
            <>
              <a href="#share" className="btn btn-ghost">
                Share link
              </a>
              <a href="#add" className="btn btn-gold">
                + Add member
              </a>
            </>
          )}
        </div>
      </div>

      {!access.manage && amMember && family.shareToken && (
        <p className="rounded-2xl border border-[#c9a54c]/40 bg-[#c9a54c]/10 px-5 py-3 text-sm text-navy">
          This family has a share link turned on: people who have the link can view the family, including your record (not your
          uploaded documents). You can leave the family at any time.
        </p>
      )}

      <nav aria-label="On this page" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {JUMP.map(([href, label]) => (
          <a key={href} href={href} className="shrink-0 rounded-full border border-line bg-card px-3.5 py-1.5 text-sm font-medium text-navy hover:border-gold">
            {label}
          </a>
        ))}
        {access.manage && (
          <a href="#manage" className="shrink-0 rounded-full border border-line bg-card px-3.5 py-1.5 text-sm font-medium text-navy hover:border-gold">
            Manage
          </a>
        )}
      </nav>

      <div id="members" className="scroll-mt-24 space-y-3">
        <FamilyCard familyId={id} name={family.name} members={members} />
        <FamilyStats records={records} />
      </div>

      <FamilyAlerts records={records} />

      <div id="latest" className="scroll-mt-24">
        <FamilyLatest records={records} />
      </div>
      <div id="together" className="scroll-mt-24">
        <FamilyTogether records={records} />
      </div>
      <div id="history" className="scroll-mt-24">
        <FamilyHistory records={records} />
      </div>
      <div id="visas" className="scroll-mt-24">
        <FamilyVisas records={records} />
      </div>
      <div id="hotels" className="scroll-mt-24">
        <FamilyStays records={records} />
      </div>

      {access.manage && (
        <>
          <section id="add" className="panel scroll-mt-24 space-y-4 p-5 sm:p-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Add member</p>
              <h2 className="mt-1 font-serif text-2xl font-bold text-navy">Add a family member</h2>
            </div>
            <AddMemberPanel familyId={id} addable={addable} staff={staff} />
          </section>

          <section id="share" className="panel scroll-mt-24 space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Share</p>
                <h2 className="mt-1 font-serif text-2xl font-bold text-navy">Family share link</h2>
              </div>
              <span className={`ml-auto rounded-full px-3 py-1 text-xs font-semibold ${family.shareToken ? "bg-ok/15 text-ok" : "bg-paper-2 text-ink-soft"}`}>
                {family.shareToken ? "Sharing on" : "Off"}
              </span>
            </div>
            <FamilyShareLinkPanel familyId={id} token={family.shareToken} />
          </section>

          <section className="panel space-y-4 p-5 sm:p-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Invite</p>
              <h2 className="mt-1 font-serif text-2xl font-bold text-navy">Invite someone who has an account</h2>
            </div>
            <InviteLinkPanel familyId={id} token={family.joinToken} />
          </section>

          <section id="manage" className="panel scroll-mt-24 space-y-5 p-5 sm:p-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Manage</p>
              <h2 className="mt-1 font-serif text-2xl font-bold text-navy">Members and family</h2>
            </div>
            {members.length > 0 && (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {members.map((m, i) => (
                  <li key={m.memberId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <Link href={`/family/${id}/members/${m.profileId}`} className="font-semibold text-navy hover:underline">
                        {m.fullName}
                      </Link>
                      <p className="text-xs text-ink-soft">{m.hasOwnAccount ? "Has their own account (edits their own record)" : "Managed in this family"}</p>
                    </div>
                    <form action={setRelationship.bind(null, id, m.memberId)} className="flex items-center gap-2">
                      <select name="relationship" defaultValue={m.relationship} aria-label={`Relationship of ${m.fullName}`} className="field min-h-0 py-2">
                        {RELATIONSHIPS.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                      <SubmitButton className="btn btn-ghost" pendingText="…">
                        Save
                      </SubmitButton>
                    </form>
                    <div className="flex gap-1">
                      <form action={moveMember.bind(null, id, m.memberId, "up")}>
                        <button disabled={i === 0} aria-label={`Move ${m.fullName} up`} className="btn btn-ghost px-3">
                          ↑
                        </button>
                      </form>
                      <form action={moveMember.bind(null, id, m.memberId, "down")}>
                        <button disabled={i === members.length - 1} aria-label={`Move ${m.fullName} down`} className="btn btn-ghost px-3">
                          ↓
                        </button>
                      </form>
                    </div>
                    <form action={removeMember.bind(null, id, m.memberId)}>
                      <ConfirmButton
                        message={
                          staff || m.hasOwnAccount || m.profileId === session.profileId
                            ? `Remove ${m.fullName} from the family? Their own record is kept.`
                            : `Remove ${m.fullName}? Unless they are in another of your families, their record (trips, visas, hotels, documents) is deleted too. A restore point is saved first.`
                        }
                      >
                        Remove
                      </ConfirmButton>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <RenameFamilyForm familyId={id} name={family.name} />
            <form action={deleteFamily.bind(null, id)} className="border-t border-line pt-4">
              <ConfirmButton message={`Delete ${family.name}? Only the family is deleted: every member's own record is kept.`}>Delete family</ConfirmButton>
              <p className="mt-2 text-xs text-ink-soft">Deleting the family keeps every member&apos;s own record.</p>
            </form>
          </section>
        </>
      )}

      {!access.manage && amMember && (
        <form action={leaveFamily.bind(null, id)} className="panel flex flex-wrap items-center gap-3 p-5">
          <p className="min-w-0 flex-1 text-sm text-ink-soft">
            You joined this family with your own record. Family members can see your record but can&apos;t change it.
          </p>
          <ConfirmButton message="Leave this family? Your record is kept.">Leave family</ConfirmButton>
        </form>
      )}
    </div>
  );
}
