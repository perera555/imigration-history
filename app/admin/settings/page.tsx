import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { hasPermission, requireAdmin } from "@/lib/session";
import { getBranding } from "@/lib/branding";
import { SettingsForm } from "./SettingsForm";
import { VerifyBackupForm } from "./DataForms";

export const metadata: Metadata = { title: "Organisation settings" };

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <Link href="/admin" className="text-sm text-ink-soft hover:text-ink">
        ← Admin panel
      </Link>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Organisation</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-navy">Settings & branding</h1>
        <p className="mt-1 text-ink-soft">Your organisation&apos;s name and look, shown to your team and customers.</p>
      </div>
      <Suspense fallback={<div className="panel h-72 animate-pulse" />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  const session = await requireAdmin();
  if (!hasPermission(session, "settings.manage")) redirect("/admin");
  const b = await getBranding(session.organizationId);
  if (!b) redirect("/admin");
  return (
    <>
      <section className="panel p-6 sm:p-8">
        <SettingsForm name={b.name} displayName={b.displayName} primaryColor={b.primaryColor ?? ""} logoUrl={b.logoUrl} locale={b.locale} />
      </section>
      <section className="panel space-y-4 p-6 sm:p-8">
        <h2 className="font-serif text-xl font-bold text-navy">Your data</h2>
        <p className="text-sm text-ink-soft">
          Download every traveller record and document of your organisation as one file — keep it as your own backup. Your records are
          never deleted, even if your licence ends.
        </p>
        <a href="/api/org/export" className="btn btn-primary" data-export>
          ⬇ Download all our data
        </a>
        <VerifyBackupForm />
      </section>
    </>
  );
}
