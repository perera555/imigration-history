import "server-only";
import { getSession } from "../session";
import { familyAccess, familyForShare, getFamily, type FamilyRow } from "./data";

/**
 * Can this request open the family's files? Yes for people who can view the family (signed in), or for
 * anyone with the family's share link (?s=<token>). Returns the family, or the response to send.
 */
export async function familyFilesAccess(request: Request, familyId: string): Promise<{ family: FamilyRow } | { response: Response }> {
  const token = new URL(request.url).searchParams.get("s");
  if (token) {
    const shared = await familyForShare(token);
    if (shared && shared.id === familyId) return { family: shared };
    return { response: new Response("This link no longer works.", { status: 404 }) };
  }
  const [session, family] = await Promise.all([getSession(), getFamily(familyId)]);
  if (!family) return { response: new Response("Not found", { status: 404 }) };
  if (!session) return { response: new Response("Please sign in to download the family PDF.", { status: 401 }) };
  if (!(await familyAccess(session, family)).view) return { response: new Response("Forbidden", { status: 403 }) };
  return { family };
}
