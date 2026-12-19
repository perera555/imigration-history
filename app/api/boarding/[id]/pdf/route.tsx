import { streamBytes } from "@/lib/stream-bytes";
import { isUuid } from "@/lib/data";
import { getDb } from "@/lib/db";
import { filesAccessDenied } from "@/lib/share";
import { renderBoardingPassPdf } from "@/lib/pdf/render";

/** One boarding pass as a real-size PDF (203 x 83 mm). Owner, admins, or anyone with the record's share link. */
export async function GET(request: Request, ctx: RouteContext<"/api/boarding/[id]/pdf">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });

  const sql = await getDb();
  const [row] = await sql<{ profileId: string }[]>`select profile_id from boarding_passes where id = ${id}`;
  if (!row) return new Response("Not found", { status: 404 });
  const denied = await filesAccessDenied(request, row.profileId, "Sign in to download boarding passes.");
  if (denied) return denied;

  const pdf = await renderBoardingPassPdf(id, row.profileId);
  if (!pdf) return new Response("Not found", { status: 404 });
  const name = `Boarding-pass-${pdf.pass.flightNumber ?? "flight"}-${pdf.pass.flightDate ?? ""}.pdf`.replace(/[^\w.\-]+/g, "-");
  return new Response(streamBytes(pdf.buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
