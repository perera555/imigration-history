import { getDb } from "@/lib/db";
import { streamBytes } from "@/lib/stream-bytes";
import { isUuid } from "@/lib/data";
import { filesAccessDenied } from "@/lib/share";

/** Shows a boarding pass file. Owner, admins, or anyone with the record's share link. */
export async function GET(request: Request, ctx: RouteContext<"/api/boarding/[id]/file">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });

  const sql = await getDb();
  const [row] = await sql<{ profileId: string; fileName: string | null; mime: string | null; data: Buffer | null }[]>`
    select profile_id, file_name, mime, data from boarding_passes where id = ${id}`;
  if (!row?.data || !row.mime) return new Response("Not found", { status: 404 });
  const denied = await filesAccessDenied(request, row.profileId, "Sign in to view boarding passes.");
  if (denied) return denied;

  const download = new URL(request.url).searchParams.get("download") === "1";
  const name = (row.fileName ?? "boarding-pass").replace(/[^\w.\- ]+/g, "_");
  return new Response(streamBytes(row.data), {
    headers: {
      "Content-Type": row.mime,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
