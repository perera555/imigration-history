import { streamBytes } from "@/lib/stream-bytes";
import { makeZip, type ZipEntry } from "@/lib/zip";
import { familyFilesAccess } from "@/lib/family/route-access";
import { memberRecordPdf, renderFamilyPdf, safeFileName } from "@/lib/family/pdf";

/**
 * "Download everything" for a family: one ZIP with the family PDF and each member's own travel record PDF.
 * Opened by people who can view the family, or with the family share link (?s=<token>).
 */
export async function GET(request: Request, ctx: RouteContext<"/api/families/[id]/download">) {
  const { id } = await ctx.params;
  const access = await familyFilesAccess(request, id);
  if ("response" in access) return access.response;
  const { family } = access;
  const { buffer, records } = await renderFamilyPdf(family);
  const entries: ZipEntry[] = [{ name: "Family immigration record.pdf", data: buffer }];
  const used = new Set<string>();
  for (const r of records) {
    const pdf = await memberRecordPdf(r.member);
    if (!pdf) continue;
    let name = safeFileName(`${r.member.fullName} (${r.member.relationship})`);
    for (let n = 2; used.has(name); n++) name = `${safeFileName(r.member.fullName)} ${n}`;
    used.add(name);
    entries.push({ name: `Members/${name} - travel record.pdf`, data: pdf.buffer });
  }
  const zip = makeZip(entries);
  return new Response(streamBytes(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${safeFileName(`${family.name} - family records`)}.zip"`,
      "Content-Length": String(zip.length),
      "Cache-Control": "private, no-store",
    },
  });
}
