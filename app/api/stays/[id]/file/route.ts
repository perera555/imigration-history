import { getDb } from "@/lib/db";
import { streamBytes } from "@/lib/stream-bytes";
import { isUuid } from "@/lib/data";
import { filesAccessDenied } from "@/lib/share";

/** Shows a stay's booking confirmation (photo / PDF). Owner, admins, or anyone with the record's share link. */
export async function GET(request: Request, ctx: RouteContext<"/api/stays/[id]/file">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });

  const sql = await getDb();
  const [doc] = await sql<{ profileId: string; fileName: string | null; mime: string | null; data: Buffer | null }[]>`
    select profile_id, file_name, mime, data from stays where id = ${id}`;
  if (!doc?.data) return new Response("Not found", { status: 404 });
  const denied = await filesAccessDenied(request, doc.profileId, "Sign in to view this file.");
  if (denied) return denied;

  const download = new URL(request.url).searchParams.get("download") === "1";
  const safeName = (doc.fileName ?? "booking").replace(/[^\w.\- ]+/g, "_");
  return new Response(streamBytes(doc.data), {
    headers: {
      "Content-Type": doc.mime ?? "application/octet-stream",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
