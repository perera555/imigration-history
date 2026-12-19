import "server-only";
import { getDb } from "./db";
import { canAccessProfile, getSession } from "./session";

/**
 * Share links: a customer can create a secret link (/share/<token>) that lets anyone who has it view their
 * record and every document, read-only. The token is random (32 bytes); turning sharing off clears it.
 * File routes accept the same token as ?s=<token>, and only for files of that one record.
 */

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export const isShareToken = (t: string | null | undefined): t is string => !!t && TOKEN.test(t);

/** The record a share token opens, or null when the token is unknown or sharing was turned off. */
export async function profileIdForShare(token: string | null | undefined): Promise<string | null> {
  if (!isShareToken(token)) return null;
  const sql = await getDb();
  const [row] = await sql<{ id: string }[]>`select id from profiles where share_token = ${token}`;
  return row?.id ?? null;
}

/** The record's current share token (null = sharing off). Show it only to the owner and admins. */
export async function shareTokenFor(profileId: string): Promise<string | null> {
  const sql = await getDb();
  const [row] = await sql<{ shareToken: string | null }[]>`select share_token from profiles where id = ${profileId}`;
  return row?.shareToken ?? null;
}

/** Query string to add to a file link opened from a share page. */
export const shareQuery = (token?: string) => (token ? `s=${encodeURIComponent(token)}` : "");

/**
 * Can this request open the private files of `profileId`? Yes for the owner and admins with the documents
 * permission, or for anyone with a valid share link of this same record (?s=<token>).
 * Returns null when allowed, otherwise the response to send.
 */
export async function filesAccessDenied(request: Request, profileId: string, signInMessage: string): Promise<Response | null> {
  const token = new URL(request.url).searchParams.get("s");
  if (token) {
    return (await profileIdForShare(token)) === profileId ? null : new Response("This link no longer works.", { status: 403 });
  }
  const session = await getSession();
  if (!session) return new Response(signInMessage, { status: 401 });
  return (await canAccessProfile(session, profileId, "documents")) ? null : new Response("Forbidden", { status: 403 });
}
