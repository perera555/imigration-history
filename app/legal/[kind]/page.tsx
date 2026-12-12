import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { currentLegal, isLegalKind } from "@/lib/legal";
import { LEGAL_KINDS, LEGAL_TITLES, type LegalKind } from "@/lib/legal-templates";
import Link from "next/link";

export async function generateMetadata({ params }: PageProps<"/legal/[kind]">): Promise<Metadata> {
  const { kind } = await params;
  return { title: isLegalKind(kind) ? LEGAL_TITLES[kind] : "Legal" };
}

export function generateStaticParams() {
  return LEGAL_KINDS.map((kind) => ({ kind }));
}

// The kind is checked before streaming starts, so unknown pages get a real 404 status.
export default async function LegalPage({ params }: PageProps<"/legal/[kind]">) {
  const { kind } = await params;
  if (!isLegalKind(kind)) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <nav className="flex flex-wrap gap-2 text-sm">
        {LEGAL_KINDS.map((k) => (
          <Link key={k} href={`/legal/${k}`} className="btn btn-ghost">
            {LEGAL_TITLES[k]}
          </Link>
        ))}
      </nav>
      <Suspense fallback={<div className="panel h-96 animate-pulse" />}>
        <Doc kind={kind} />
      </Suspense>
    </div>
  );
}

async function Doc({ kind }: { kind: LegalKind }) {
  const doc = await currentLegal(kind);
  return (
    <article className="panel p-6 sm:p-8">
      <h1 className="font-serif text-3xl font-bold text-navy">{doc.title}</h1>
      <p className="mt-1 text-sm text-ink-soft" data-legal-version>
        {doc.template ? "Template — not yet reviewed and published" : `Version ${doc.version} · published ${doc.publishedAt?.toISOString().slice(0, 10)}`}
      </p>
      <div className="mt-6 whitespace-pre-line leading-relaxed">{doc.body}</div>
    </article>
  );
}
