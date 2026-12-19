import { getDb } from "@/lib/db";
import { streamBytes } from "@/lib/stream-bytes";
import { isUuid } from "@/lib/data";
import { filesAccessDenied } from "@/lib/share";

/** The original whole-passport PDF. Owner, admins, or anyone with the record's share link. */
export async function GET(request: Request, ctx: RouteContext<"/api/passport-documents/[id]">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });

  const sql = await getDb();
  const [doc] = await sql<{ profileId: string; fileName: string; mime: string; data: Buffer }[]>`
    select profile_id, file_name, mime, data from passport_documents where id = ${id} and complete`;
  if (!doc) return new Response("Not found", { status: 404 });
  const denied = await filesAccessDenied(request, doc.profileId, "Sign in to view passport documents.");
  if (denied) return denied;

  const download = new URL(request.url).searchParams.get("download") === "1";
  const safeName = doc.fileName.replace(/[^\w.\- ]+/g, "_");
  return new Response(streamBytes(doc.data), {
    headers: {
      "Content-Type": doc.mime,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
