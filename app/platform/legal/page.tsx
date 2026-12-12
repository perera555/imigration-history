import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireSuperAdmin } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { currentLegal } from "@/lib/legal";
import { LEGAL_KINDS } from "@/lib/legal-templates";
import { PublishLegalForm } from "./forms";

export const metadata: Metadata = { title: "Legal documents" };

export default function PlatformLegalPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <Link href="/platform" className="text-sm text-ink-soft hover:text-ink">
        ← Platform
      </Link>
      <div>
        <h1 className="font-serif text-3xl font-bold text-navy">Legal documents</h1>
        <p className="mt-1 text-ink-soft">
          Starting texts are generic templates — have them reviewed by a lawyer before publishing. Each publish creates a new version; old
          versions and who accepted them are kept.
        </p>
      </div>
      <Suspense fallback={<div className="panel h-96 animate-pulse" />}>
        <Docs />
      </Suspense>
    </div>
  );
}

async function Docs() {
  await requireSuperAdmin();
  return (
    <>
      {await Promise.all(
        LEGAL_KINDS.map(async (kind) => {
          const doc = await currentLegal(kind);
          const versions = await prisma().legalDocument.findMany({
            where: { kind },
            orderBy: { version: "desc" },
            select: { id: true, version: true, publishedAt: true, requiresAcceptance: true, _count: { select: { acceptances: true } } },
          });
          return (
            <section key={kind} className="panel space-y-4 p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-serif text-xl font-bold text-navy">{doc.title}</h2>
                <Link href={`/legal/${kind}`} className="text-sm underline">
                  View public page
                </Link>
              </div>
              {versions.length > 0 && (
                <ul className="text-sm text-ink-soft">
                  {versions.map((v) => (
                    <li key={v.id}>
                      Version {v.version} · {v.publishedAt?.toISOString().slice(0, 10)} · {v.requiresAcceptance ? `must accept · ${v._count.acceptances} accepted` : "no acceptance needed"}
                    </li>
                  ))}
                </ul>
              )}
              <PublishLegalForm kind={kind} title={doc.title} body={doc.body} />
            </section>
          );
        }),
      )}
    </>
  );
}
