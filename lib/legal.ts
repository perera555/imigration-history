import "server-only";
import { prisma } from "./prisma";
import { LEGAL_KINDS, LEGAL_TEMPLATES, LEGAL_TITLES, type LegalKind } from "./legal-templates";

export type LegalDoc = { id: string | null; kind: LegalKind; version: number; title: string; body: string; requiresAcceptance: boolean; publishedAt: Date | null; template: boolean };

export const isLegalKind = (k: string): k is LegalKind => (LEGAL_KINDS as readonly string[]).includes(k);

/** The latest published version, or the built-in template (version 0) when none is published. */
export async function currentLegal(kind: LegalKind): Promise<LegalDoc> {
  const row = await prisma().legalDocument.findFirst({ where: { kind, publishedAt: { not: null } }, orderBy: { version: "desc" } });
  if (row) return { ...row, kind, template: false };
  return { id: null, kind, version: 0, title: LEGAL_TITLES[kind], body: LEGAL_TEMPLATES[kind], requiresAcceptance: false, publishedAt: null, template: true };
}

/** Published documents that require acceptance and that this account has not accepted yet (latest versions only). */
export async function pendingAcceptances(accountId: string) {
  const out: LegalDoc[] = [];
  for (const kind of LEGAL_KINDS) {
    const doc = await currentLegal(kind);
    if (!doc.id || !doc.requiresAcceptance) continue;
    const accepted = await prisma().legalAcceptance.findUnique({ where: { documentId_accountId: { documentId: doc.id, accountId } } });
    if (!accepted) out.push(doc);
  }
  return out;
}
