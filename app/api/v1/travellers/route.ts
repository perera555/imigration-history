import { authenticateApi } from "@/lib/api-keys";
import { listProfiles } from "@/lib/data";

/**
 * GET /api/v1/travellers — the organisation's travellers (summary only: no documents, photos or passport scans).
 * Auth: "Authorization: Bearer ihk_…" with the "customers.read" scope. Optional ?branch=<id>|none.
 */
export async function GET(request: Request) {
  const caller = await authenticateApi(request, "customers.read");
  if (caller instanceof Response) return caller;
  const branch = new URL(request.url).searchParams.get("branch") ?? undefined;
  const rows = await listProfiles(caller.organizationId, branch);
  return Response.json(
    {
      travellers: rows.map((p) => ({
        id: p.id,
        fullName: p.fullName,
        nationality: p.nationality,
        branchId: p.branchId,
        tripCount: p.tripCount,
        countryCount: p.countryCount,
        firstTrip: p.firstTrip,
        lastTrip: p.lastTrip,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
