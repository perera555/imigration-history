import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getSession } from "@/lib/session";
import { getDb } from "@/lib/db";
import { JoinFamilyForm } from "@/components/family/FamilyForms";

export const metadata: Metadata = { title: "Join a family", referrer: "no-referrer" };

/** Invite link: someone with their own account adds their own record to a family. */
export default function JoinPage({ params }: PageProps<"/family/join/[token]">) {
  return (
    <div className="mx-auto max-w-lg">
      <Suspense fallback={<div className="panel h-64 animate-pulse" />}>
        <Join params={params} />
      </Suspense>
    </div>
  );
}

async function Join({ params }: { params: PageProps<"/family/join/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  const sql = await getDb();
  const [family] = await sql<{ id: string; name: string; members: number }[]>`
    select f.id, f.name, (select count(*)::int from family_members m where m.family_id = f.id) as members
    from families f where f.join_token = ${token.slice(0, 100)}`;
  const session = await getSession();

  if (!family) {
    return (
      <div className="panel space-y-3 p-8 text-center">
        <h1 className="font-serif text-2xl font-bold text-navy">This invite link doesn&apos;t work</h1>
        <p className="text-ink-soft">It may have been turned off or replaced. Ask the family for a new link.</p>
      </div>
    );
  }

  const already =
    !!session?.profileId && (await sql`select 1 from family_members where family_id = ${family.id} and profile_id = ${session.profileId}`).length > 0;

  return (
    <div className="id-card space-y-5 rounded-3xl p-6 sm:p-8">
      <div className="relative z-10 space-y-5">
        <div className="text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[#e2c574]">Family invite</p>
          <h1 className="mt-2 font-serif text-3xl font-bold text-white">{family.name}</h1>
          <p className="mt-1 text-sm text-white/70">
            {family.members} {family.members === 1 ? "member" : "members"}
          </p>
        </div>
        <div className="rounded-2xl bg-white p-5 text-ink">
          {!session ? (
            <div className="space-y-3 text-center">
              <p>Sign in to your own account, then open this invite link again to join with your record. New here? Create an account first.</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/login" className="btn btn-gold">
                  Sign in
                </Link>
                <Link href="/register" className="btn btn-ghost">
                  Create account
                </Link>
              </div>
            </div>
          ) : session.role === "admin" ? (
            <p className="text-center">
              You&apos;re signed in as staff. Admins add records from the family page instead. To join with your own record, sign in with your personal account.
            </p>
          ) : already ? (
            <div className="space-y-3 text-center">
              <p>You&apos;re already in this family.</p>
              <Link href={`/family/${family.id}`} className="btn btn-gold">
                Open family
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-ink-soft">
                Your own record (travel card, trips, visas and hotels) will show in this family. The family can see it but
                can&apos;t change it, and you keep editing it from your own account. If the family turns on a share link, people
                with that link can view it too (not your uploaded documents). You can leave the family at any time.
              </p>
              <JoinFamilyForm token={token} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
