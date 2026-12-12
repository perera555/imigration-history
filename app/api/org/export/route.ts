import { gzipSync } from "node:zlib";
import { getDb } from "@/lib/db";
import { buildBackup } from "@/lib/backup";
import { getSession, hasPermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/org/export — all of the caller's organisation's traveller records and documents as one file
 * (gzipped JSON lines with per-table counts, checkable on the Settings page). Owners / admins with
 * "settings.manage" only. Never includes other organisations or account passwords.
 */
export async function GET() {
  const session = await getSession();
  if (!session || session.role !== "admin" || !hasPermission(session, "settings.manage")) return new Response("Not allowed.", { status: 403 });
  const org = await prisma().organization.findUnique({ where: { id: session.organizationId }, select: { id: true, slug: true, name: true } });
  if (!org) return new Response("Not found.", { status: 404 });
  const { text, records } = await buildBackup(await getDb(), { organizationId: org.id }, { organization: org.name, organizationId: org.id });
  await audit(session, "organization.exported", { type: "organization", id: org.id }, { records });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(gzipSync(text)), {
    headers: {
      "Content-Type": "application/gzip",
      "Content-Disposition": `attachment; filename="${org.slug}-export-${date}.jsonl.gz"`,
      "Cache-Control": "private, no-store",
    },
  });
}
