import { renderToBuffer } from "@react-pdf/renderer";
import { streamBytes } from "@/lib/stream-bytes";
import { boardingTrips, getBoardingPasses, getProfile, getTrips, isUuid } from "@/lib/data";
import { getDb } from "@/lib/db";
import { filesAccessDenied } from "@/lib/share";
import { SingleBoardingPassPdf } from "@/lib/pdf/BoardingPassPdf";

/** One boarding pass as a real-size PDF (203 x 83 mm). Owner, admins, or anyone with the record's share link. */
export async function GET(request: Request, ctx: RouteContext<"/api/boarding/[id]/pdf">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });

  const sql = await getDb();
  const [row] = await sql<{ profileId: string }[]>`select profile_id from boarding_passes where id = ${id}`;
  if (!row) return new Response("Not found", { status: 404 });
  const denied = await filesAccessDenied(request, row.profileId, "Sign in to download boarding passes.");
  if (denied) return denied;

  const [profile, passes, trips] = await Promise.all([getProfile(row.profileId), getBoardingPasses(row.profileId), getTrips(row.profileId)]);
  const pass = passes.find((p) => p.id === id);
  if (!profile || !pass) return new Response("Not found", { status: 404 });
  const tripLabel = pass.tripId ? (boardingTrips(trips).find((t) => t.id === pass.tripId)?.label ?? null) : null;

  const buffer = await renderToBuffer(<SingleBoardingPassPdf pass={pass} passenger={profile.fullName} tripLabel={tripLabel} />);
  const name = `Boarding-pass-${pass.flightNumber ?? "flight"}-${pass.flightDate ?? ""}.pdf`.replace(/[^\w.\-]+/g, "-");
  return new Response(streamBytes(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
