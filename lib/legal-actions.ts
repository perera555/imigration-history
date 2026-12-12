"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { prisma } from "./prisma";
import { audit } from "./audit";
import { getSession, requireSuperAdmin } from "./session";
import { clientIp } from "./rate-limit";
import { isLegalKind } from "./legal";

export type LegalState = { error?: string; ok?: string } | undefined;

/** Super-admin: publishes a new version of a legal document (old versions and acceptances are kept). */
export async function publishLegal(_: LegalState, form: FormData): Promise<LegalState> {
  const session = await requireSuperAdmin();
  const kind = String(form.get("kind") ?? "");
  const title = String(form.get("title") ?? "").trim().slice(0, 120);
  const body = String(form.get("body") ?? "").trim();
  if (!isLegalKind(kind)) return { error: "Unknown document." };
  if (!title || body.length < 50) return { error: "Enter a title and the full text." };
  const last = await prisma().legalDocument.findFirst({ where: { kind }, orderBy: { version: "desc" } });
  const version = (last?.version ?? 0) + 1;
  const doc = await prisma().legalDocument.create({
    data: { kind, version, title, body, requiresAcceptance: form.get("requiresAcceptance") === "on", publishedAt: new Date() },
  });
  await audit(session, "legal.published", { type: "legal_document", id: doc.id, organizationId: null }, { kind, version });
  refresh();
  return { ok: `${title} version ${version} published.` };
}

/** The signed-in account accepts a published legal document version. */
export async function acceptLegal(documentId: string) {
  const session = await getSession();
  if (!session) return;
  const doc = await prisma().legalDocument.findUnique({ where: { id: documentId } });
  if (!doc?.publishedAt) return;
  await prisma().legalAcceptance.upsert({
    where: { documentId_accountId: { documentId, accountId: session.adminId } },
    create: { documentId, accountId: session.adminId, ip: clientIp(await headers()) },
    update: {},
  });
  await audit(session, "legal.accepted", { type: "legal_document", id: documentId }, { kind: doc.kind, version: doc.version });
  refresh();
}
