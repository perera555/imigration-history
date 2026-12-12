import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { hasPermission, requireAdmin } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { hasFeature } from "@/lib/licensing";
import { revokeApiKey } from "@/lib/api-key-actions";
import { ConfirmButton } from "@/components/SubmitButton";
import { CreateApiKeyForm } from "./forms";

export const metadata: Metadata = { title: "API keys" };

export default function ApiKeysPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <Link href="/admin" className="text-sm text-ink-soft hover:text-ink">
        ← Admin panel
      </Link>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Organisation</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-navy">API keys</h1>
        <p className="mt-1 text-ink-soft">Let your own systems read your organisation&apos;s records.</p>
      </div>
      <Suspense fallback={<div className="panel h-72 animate-pulse" />}>
        <Keys />
      </Suspense>
    </div>
  );
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "—");

async function Keys() {
  const session = await requireAdmin();
  if (!hasPermission(session, "settings.manage")) redirect("/admin");
  if (!(await hasFeature(session.organizationId, "api"))) {
    return <div className="panel p-6 text-ink-soft">API access is part of the Enterprise plan.</div>;
  }
  const keys = await prisma().apiKey.findMany({ where: { organizationId: session.organizationId }, orderBy: { createdAt: "desc" } });
  return (
    <>
      <section className="panel p-6">
        <CreateApiKeyForm />
      </section>
      <section className="panel p-6 text-sm">
        <h2 className="font-serif text-xl font-bold text-navy">Using the API</h2>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-paper-2 p-3 font-mono text-xs">{`curl -H "Authorization: Bearer ihk_…" https://<your-site>/api/v1/travellers`}</pre>
      </section>
      {keys.length > 0 && (
        <section className="panel p-6">
          <table className="w-full text-sm">
            <thead className="text-left text-ink-soft">
              <tr>
                <th className="py-1">Name</th>
                <th>Key</th>
                <th>Permissions</th>
                <th>Last used</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.id} className="border-t border-line" data-key={k.name}>
                  <td className="py-2 font-medium">{k.name}</td>
                  <td className="font-mono">…{k.keyHint}</td>
                  <td>{k.scopes.join(", ")}</td>
                  <td>{day(k.lastUsedAt)}</td>
                  <td className="text-right">
                    {k.revokedAt ? (
                      <span className="text-ink-soft">Revoked {day(k.revokedAt)}</span>
                    ) : (
                      <form action={revokeApiKey.bind(null, k.id)}>
                        <ConfirmButton message={`Revoke “${k.name}”? Systems using it stop working at once.`} className="btn btn-ghost text-danger">
                          Revoke
                        </ConfirmButton>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
