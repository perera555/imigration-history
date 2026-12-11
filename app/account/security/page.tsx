import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireAuth } from "@/lib/session";
import { getDb } from "@/lib/db";
import { EnableTwoFactor, PasswordConfirmed, SignOutEverywhere } from "./forms";

export const metadata: Metadata = { title: "Security" };

export default function SecurityPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Your account</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-navy">Security</h1>
        <p className="mt-1 text-ink-soft">Protect the passport, visa and travel details in your account.</p>
      </div>
      <Suspense fallback={<div className="panel h-72 animate-pulse" />}>
        <Security />
      </Suspense>
    </div>
  );
}

async function Security() {
  const session = await requireAuth();
  const sql = await getDb();
  const [row] = await sql<{ totpEnabled: boolean; backupLeft: number; lastLoginAt: Date | null }[]>`
    select totp_enabled, coalesce(array_length(totp_backup_codes, 1), 0)::int as backup_left, last_login_at from admins where id = ${session.adminId}`;

  return (
    <div className="space-y-6">
      <section className="panel space-y-4 p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-serif text-xl font-bold text-navy">Two-step sign-in</h2>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${row.totpEnabled ? "bg-ok/15 text-ok" : "bg-paper-2 text-ink-soft"}`}>
            {row.totpEnabled ? "On" : "Off"}
          </span>
        </div>
        <p className="text-sm text-ink-soft">
          After your password, you also type a code from an app on your phone. Someone who learns your password still can&apos;t sign in.
          {session.role === "admin" && " Strongly recommended for admins."}
        </p>
        {row.totpEnabled ? (
          <div className="space-y-5">
            <p className="text-sm">
              Backup codes left: <b>{row.backupLeft}</b>
            </p>
            <PasswordConfirmed kind="codes" />
            <PasswordConfirmed kind="disable" />
          </div>
        ) : (
          <EnableTwoFactor />
        )}
      </section>

      <section className="panel space-y-3 p-6">
        <h2 className="font-serif text-xl font-bold text-navy">Sessions</h2>
        <p className="text-sm text-ink-soft">
          Last sign-in: {row.lastLoginAt ? row.lastLoginAt.toISOString().slice(0, 16).replace("T", " ") + " UTC" : "—"}. Lost a phone or used a shared computer? End every other
          session. Changing your password does this too.
        </p>
        <SignOutEverywhere />
      </section>

      <section className="panel space-y-2 p-6">
        <h2 className="font-serif text-xl font-bold text-navy">Password</h2>
        <p className="text-sm text-ink-soft">
          After {5} wrong passwords in a row the account locks for 15 minutes.{" "}
          <Link href={session.role === "admin" ? "/admin/admins" : "/account#password"} className="font-semibold text-navy underline">
            Change password
          </Link>
        </p>
      </section>
    </div>
  );
}
