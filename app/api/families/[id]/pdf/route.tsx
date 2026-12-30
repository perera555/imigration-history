import { streamBytes } from "@/lib/stream-bytes";
import { familyFilesAccess } from "@/lib/family/route-access";
import { renderFamilyPdf, safeFileName } from "@/lib/family/pdf";

/** The family PDF. ?view=1 opens it in the browser; otherwise it downloads. ?s=<token>: family share link. */
export async function GET(request: Request, ctx: RouteContext<"/api/families/[id]/pdf">) {
  const { id } = await ctx.params;
  const access = await familyFilesAccess(request, id);
  if ("response" in access) return access.response;
  const { buffer } = await renderFamilyPdf(access.family);
  const inline = new URL(request.url).searchParams.get("view") === "1";
  return new Response(streamBytes(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safeFileName(`${access.family.name} - family immigration record`)}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
