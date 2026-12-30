import { streamBytes } from "@/lib/stream-bytes";
import { canAccessProfile, getSession } from "@/lib/session";
import { profileIdForShare } from "@/lib/share";
import { ALL_PARTS, renderRecordPdf, type RecordParts } from "@/lib/pdf/render";

export async function GET(request: Request, ctx: RouteContext<"/api/profiles/[id]/pdf">) {
  // ?view=1 opens the PDF in the browser; otherwise it downloads.
  const url = new URL(request.url);
  const inline = url.searchParams.get("view") === "1";
  // ?parts=card,latest,record,stays,visas,boarding chooses what to include (default: everything). ?only=visas = card + visas.
  const requested = (url.searchParams.get("parts") ?? "").split(",").map((p) => p.trim());
  const ALL = ["card", "latest", "record", "stays", "visas", "boarding"];
  const parts: RecordParts =
    url.searchParams.get("only") === "visas"
      ? { card: true, record: false, visas: true }
      : requested.some((p) => ALL.includes(p))
        ? {
            card: requested.includes("card"),
            latest: requested.includes("latest"),
            record: requested.includes("record"),
            stays: requested.includes("stays"),
            visas: requested.includes("visas"),
            boarding: requested.includes("boarding"),
          }
        : ALL_PARTS;
  const { id } = await ctx.params;
  const session = await getSession();
  // Hotels and boarding passes are private: only the owner, admins and the record's share link (?s=<token>) get them.
  const canSeePrivate =
    (!!session && (await canAccessProfile(session, id, "documents"))) || (await profileIdForShare(url.searchParams.get("s"))) === id;

  const pdf = await renderRecordPdf(id, parts, canSeePrivate);
  if (!pdf) return Response.json({ error: "Not found" }, { status: 404 });

  const fileName = `${pdf.visasOnly ? "Visas" : "Immigration-History"}-${pdf.profile.fullName.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`;
  return new Response(streamBytes(pdf.buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
