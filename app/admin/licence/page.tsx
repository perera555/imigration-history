import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireOrgAdmin } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getEntitlement, usage, type LimitName } from "@/lib/licensing";
import { revokeOwnDevice } from "@/lib/licence-actions";
import { ConfirmButton } from "@/components/SubmitButton";
import { ActivateLicenceForm } from "./forms";
import { LicenceStatus, dateTime, shortDate } from "@/app/platform/ui";

export const metadata: Metadata = { title: "Licence & devices" };

export default function LicencePage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <Link href="/admin" className="text-sm text-ink-soft hover:text-ink">
        ← Admin panel
      </Link>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Subscription</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-navy">Licence & devices</h1>
        <p className="mt-1 text-ink-soft">Your plan, what it allows, and the devices using it.</p>
      </div>
      <Suspense fallback={<div className="panel h-72 animate-pulse" />}>
        <Licence />
      </Suspense>
    </div>
  );
}

const LIMITS: [LimitName, string][] = [
  ["users", "Accounts"],
  ["customers", "Traveller records"],
  ["devices", "Devices"],
  ["branches", "Branches"],
];

async function Licence() {
  const session = await requireOrgAdmin();
  const e = await getEntitlement(session.organizationId);
  const used = Object.fromEntries(await Promise.all(LIMITS.map(async ([k]) => [k, await usage(session.organizationId, k)] as const)));
  const devices = e.licenceId
    ? await prisma().licenceActivation.findMany({ where: { licenceId: e.licenceId, revokedAt: null }, orderBy: { lastSeen: "desc" } })
    : [];
  const banner =
    e.state === "active"
      ? null
      : e.state === "free"
        ? "You're on the Free plan. Enter a licence key or subscribe to unlock more."
        : `Your licence is ${e.state}. Your records are kept and can still be viewed and downloaded; renew to add or change records.`;

  return (
    <div className="space-y-8">
      {banner && <p className={`panel p-4 text-sm font-medium ${e.readOnly ? "border-danger text-danger" : "text-navy"}`}>{banner}</p>}
      <section className="panel p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-serif text-2xl font-bold text-navy">{e.planName}</h2>
          <LicenceStatus status={e.state === "free" ? "unused" : e.state} />
          <span className="ml-auto text-sm text-ink-soft">
            {e.state === "active" ? (e.expiresAt ? `Renews / expires ${shortDate(e.expiresAt)}` : "Never expires") : ""}
          </span>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {LIMITS.map(([k, label]) => {
            const max = e.limits[k];
            const pct = max ? Math.min(100, Math.round((used[k] / max) * 100)) : 0;
            return (
              <div key={k} className="rounded-xl bg-paper/60 px-4 py-3">
                <p className="text-xl font-bold text-navy">
                  {used[k]}
                  <span className="text-sm font-normal text-ink-soft"> / {max === null ? "unlimited" : max}</span>
                </p>
                <p className="text-sm text-ink-soft">{label}</p>
                {max !== null && (
                  <div className="mt-2 h-1.5 rounded-full bg-line" aria-hidden>
                    <div className={`h-1.5 rounded-full ${pct >= 100 ? "bg-danger" : "bg-navy"}`} style={{ width: `${pct}%` }} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-ink-soft">Included: {e.features.map((f) => f.replace(/_/g, " ")).join(" · ")}</p>
      </section>

      <section className="panel p-6">
        <h2 className="font-serif text-xl font-bold text-navy">Enter a licence key</h2>
        <p className="mb-4 mt-1 text-sm text-ink-soft">Bought a licence? Enter its key here; it starts today.</p>
        <ActivateLicenceForm />
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-line px-6 py-4">
          <h2 className="font-serif text-xl font-bold text-navy">Devices</h2>
          <p className="text-sm text-ink-soft">
            Browsers and installed apps signed in to your organisation. Removing a device frees its place; it doesn&apos;t delete any data.
          </p>
        </div>
        <div className="divide-y divide-line">
          {devices.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center gap-3 px-6 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {d.deviceName || "Device"} <span className="font-normal text-ink-soft">{d.platform}</span>
                </p>
                <p className="text-xs text-ink-soft">Last used {dateTime(d.lastSeen)}</p>
              </div>
              <form action={revokeOwnDevice.bind(null, d.id)}>
                <ConfirmButton message="Remove this device? It will need a free place to be used again." className="btn btn-ghost py-1! text-xs">
                  Remove
                </ConfirmButton>
              </form>
            </div>
          ))}
          {!devices.length && <p className="px-6 py-4 text-sm text-ink-soft">No devices registered yet.</p>}
        </div>
      </section>
    </div>
  );
}
