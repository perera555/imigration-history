"use server";

import { randomBytes } from "node:crypto";
import { refresh } from "next/cache";
import { getDb } from "./db";
import { audit } from "./audit";
import { isUuid } from "./data";
import { canAccessProfile, requireAuth } from "./session";

export type ShareState = { error?: string; ok?: string } | undefined;

/** The record's owner, or an admin who may edit it. */
async function authorise(profileId: string) {
  const session = await requireAuth();
  if (!isUuid(profileId) || !(await canAccessProfile(session, profileId, "write"))) return null;
  return session;
}

/** Creates a share link, or replaces the old one (the old link stops working at once). */
export async function createShareLink(profileId: string): Promise<ShareState> {
  const session = await authorise(profileId);
  if (!session) return { error: "Record not found." };
  const sql = await getDb();
  const token = randomBytes(32).toString("base64url");
  const [row] = await sql<{ hadLink: boolean }[]>`
    update profiles p set share_token = ${token}
    from (select share_token is not null as had_link from profiles where id = ${profileId}) old
    where p.id = ${profileId} returning old.had_link`;
  await audit(session, row?.hadLink ? "share_link.replaced" : "share_link.created", { type: "profile", id: profileId });
  refresh();
  return { ok: row?.hadLink ? "New link made. The old link no longer works." : "Share link made." };
}

/** Turns sharing off: the link stops working at once. */
export async function stopShareLink(profileId: string): Promise<ShareState> {
  const session = await authorise(profileId);
  if (!session) return { error: "Record not found." };
  const sql = await getDb();
  await sql`update profiles set share_token = null where id = ${profileId}`;
  await audit(session, "share_link.stopped", { type: "profile", id: profileId });
  refresh();
  return { ok: "Sharing is off. The link no longer works." };
}
