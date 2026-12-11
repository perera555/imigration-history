import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireSuperAdmin } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { isUuid } from "@/lib/data";
import { revokeDeviceAsSuperAdmin, setLicenceStatusAction } from "@/lib/licence-actions";
import { ConfirmButton } from "@/components/SubmitButton";
import { RenewForm, TransferForm } from "../../forms";
import { LicenceStatus, dateTime, shortDate } from "../../ui";

export const metadata: Metadata = { title: "Licence" };

export default function LicencePage({ params }: PageProps<"/platform/licences/[id]">) {
  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <Link href="/platform" className="text-sm text-ink-soft hover:text-ink">
        ← Platform & licences
      </Link>
      <Suspense fallback={<div className="panel h-96 animate-pulse" />}>
        <Licence params={params} />
      </Suspense>
    </div>
  );
}

async function Licence({ params }: { params: PageProps<"/platform/licences/[id]">["params"] }) {
  await requireSuperAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const db = prisma();
  const [l, orgs] = await Promise.all([
    db.licence.findUnique({
      where: { id },
      include: {
        plan: true,
        organization: { select: { id: true, name: true } },
        activations: { orderBy: { lastSeen: "desc" } },
        events: { orderBy: { createdAt: "desc" }, take: 100 },
      },
    }),
    db.organization.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, kind: true } }),
  ]);
  if (!l) notFound();
  const internal = l.keyHash.startsWith("internal:");
  const active = l.activations.filter((a) => !a.revokedAt);
  const rows: [string, React.ReactNode][] = [
    ["Key", <span key="k" className="font-mono">…{l.keyHint}</span>],
    ["Plan", l.plan.name],
    ["Organisation", l.organization?.name ?? "Not activated yet"],
    ["Status", <LicenceStatus key="s" status={l.status} />],
    ["Starts", l.startsAt ? shortDate(l.startsAt) : "—"],
    ["Expires", l.expiresAt ? shortDate(l.expiresAt) : "Never"],
    ["Limits (override)", [l.maxUsers && `${l.maxUsers} accounts`, l.maxCustomers && `${l.maxCustomers} travellers`, l.maxDevices && `${l.maxDevices} devices`].filter(Boolean).join(", ") || "Plan defaults"],
    ["Created", `${dateTime(l.createdAt)}${l.createdBy ? ` by ${l.createdBy}` : ""}`],
    ["Notes", l.notes ?? "—"],
  ];
  if (l.suspendedReason) rows.push(["Suspended because", l.suspendedReason]);

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Licence</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-navy">
          {l.plan.name} · …{l.keyHint}
        </h1>
      </div>

      <section className="panel p-6">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[12rem_1fr]">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-sm text-ink-soft">{k}</dt>
              <dd className="text-sm font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      {internal ? (
        <p className="panel p-6 text-sm text-ink-soft">This is the complimentary licence of the original installation. It can&apos;t be changed here.</p>
      ) : (
        <section className="panel space-y-6 p-6">
          <h2 className="font-serif text-xl font-bold text-navy">Manage</h2>
          {l.status !== "cancelled" && <RenewForm licenceId={l.id} />}
          <div className="flex flex-wrap gap-2">
            {l.status === "active" && (
              <form action={setLicenceStatusAction.bind(null, l.id, "suspended")} className="flex flex-wrap items-center gap-2">
                <input name="reason" className="field w-64" placeholder="Reason (shown to support only)" />
                <ConfirmButton message="Suspend this licence? The organisation becomes read-only (nothing is deleted)." className="btn btn-ghost">
                  Suspend
                </ConfirmButton>
              </form>
            )}
            {l.status === "suspended" && (
              <form action={setLicenceStatusAction.bind(null, l.id, "active")}>
                <ConfirmButton message="Resume this licence?" className="btn btn-primary">
                  Resume
                </ConfirmButton>
              </form>
            )}
            {l.status !== "cancelled" && (
              <form action={setLicenceStatusAction.bind(null, l.id, "cancelled")}>
                <ConfirmButton message="Cancel this licence for good? The organisation keeps its data (read-only). This can't be undone." className="btn btn-danger">
                  Cancel licence
                </ConfirmButton>
              </form>
            )}
          </div>
          {l.status !== "cancelled" && (
            <TransferForm licenceId={l.id} organizations={orgs.filter((o) => o.id !== l.organizationId).map((o) => ({ value: o.id, label: `${o.name} (${o.kind})` }))} />
          )}
        </section>
      )}

      <section className="panel overflow-hidden">
        <div className="border-b border-line px-6 py-4">
          <h2 className="font-serif text-xl font-bold text-navy">Devices ({active.length})</h2>
        </div>
        <div className="divide-y divide-line">
          {l.activations.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-3 px-6 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{a.deviceName || "Device"} <span className="font-normal text-ink-soft">{a.platform}</span></p>
                <p className="text-xs text-ink-soft">
                  First {dateTime(a.firstSeen)} · last {dateTime(a.lastSeen)}
                  {a.revokedAt && ` · removed ${dateTime(a.revokedAt)}`}
                </p>
              </div>
              {!a.revokedAt && (
                <form action={revokeDeviceAsSuperAdmin.bind(null, a.id)}>
                  <ConfirmButton message="Remove this device from the licence?" className="btn btn-ghost py-1! text-xs">
                    Remove
                  </ConfirmButton>
                </form>
              )}
            </div>
          ))}
          {!l.activations.length && <p className="px-6 py-4 text-sm text-ink-soft">No devices yet.</p>}
        </div>
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-line px-6 py-4">
          <h2 className="font-serif text-xl font-bold text-navy">History</h2>
        </div>
        <ol className="divide-y divide-line">
          {l.events.map((e) => (
            <li key={e.id} className="flex flex-wrap gap-3 px-6 py-3 text-sm">
              <span className="w-44 shrink-0 text-ink-soft">{dateTime(e.createdAt)}</span>
              <span className="font-semibold capitalize">{e.type.replace(/_/g, " ")}</span>
              <span className="text-ink-soft">{e.actor}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
