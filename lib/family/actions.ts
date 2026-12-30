"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { getDb } from "../db";
import { isUuid } from "../data";
import { requireAuth, type Account } from "../session";
import { flash } from "../flash";
import { audit } from "../audit";
import { saveRestorePoint } from "../backup";
import { checkLimit } from "../licensing";
import { familyAccess, getFamily, isRelationship, type FamilyRow } from "./data";

/** Family actions. They only add or remove links between records; the records themselves are never edited here. */

export type FamilyFormState = { error?: string; ok?: string } | undefined;

const text = (form: FormData, key: string, max: number) => {
  const v = String(form.get(key) ?? "").trim().slice(0, max);
  return v || null;
};
const isDate = (v: string | null) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

async function manageable(familyId: string): Promise<{ session: Account; family: FamilyRow } | { error: string }> {
  const session = await requireAuth();
  const family = await getFamily(familyId);
  const access = await familyAccess(session, family);
  if (!family || !access.manage) return { error: "You can't change this family." };
  return { session, family };
}

export async function createFamily(_: FamilyFormState, form: FormData): Promise<FamilyFormState> {
  const session = await requireAuth();
  if (session.role === "admin" && !(await import("../session")).hasPermission(session, "customers.write")) {
    return { error: "You don't have permission to add families." };
  }
  const name = text(form, "name", 120);
  if (!name) return { error: "Enter a family name, e.g. Perera family." };
  const sql = await getDb();
  const [row] = await sql<{ id: string }[]>`
    insert into families (organization_id, name, created_by) values (${session.organizationId}, ${name}, ${session.adminId}) returning id`;
  // A customer's own record goes in straight away (they can change the relationship).
  if (session.role !== "admin" && session.profileId && form.get("addMe") === "on") {
    const relationship = text(form, "myRelationship", 40) ?? "Other";
    await sql`insert into family_members (family_id, profile_id, relationship) values (${row.id}, ${session.profileId}, ${isRelationship(relationship) ? relationship : "Other"})`;
  }
  await audit(session, "family.created", { type: "family", id: row.id });
  await flash(`${name} created. Now add the family members.`);
  redirect(`/family/${row.id}`);
}

export async function renameFamily(familyId: string, _: FamilyFormState, form: FormData): Promise<FamilyFormState> {
  const r = await manageable(familyId);
  if ("error" in r) return r;
  const name = text(form, "name", 120);
  if (!name) return { error: "Enter a family name." };
  const sql = await getDb();
  await sql`update families set name = ${name}, updated_at = now() where id = ${familyId}`;
  refresh();
  return { ok: "Family name saved." };
}

/** Deletes the family only: every member's single record stays exactly as it is. */
export async function deleteFamily(familyId: string) {
  const r = await manageable(familyId);
  if ("error" in r) return;
  const sql = await getDb();
  await sql`delete from families where id = ${familyId}`;
  await audit(r.session, "family.deleted", { type: "family", id: familyId });
  await flash(`${r.family.name} deleted. Everyone's own records are kept.`);
  redirect("/family");
}

async function nextPosition(familyId: string) {
  const sql = await getDb();
  const [{ n }] = await sql<{ n: number }[]>`select coalesce(max(position), -1)::int + 1 as n from family_members where family_id = ${familyId}`;
  return n;
}

/** Adds a record that already exists (the customer's own, or for staff any record of the organisation). */
export async function addExistingMember(familyId: string, _: FamilyFormState, form: FormData): Promise<FamilyFormState> {
  const r = await manageable(familyId);
  if ("error" in r) return r;
  const { session } = r;
  const profileId = String(form.get("profileId") ?? "");
  const relationship = text(form, "relationship", 40) ?? "";
  if (!isUuid(profileId)) return { error: "Search for the person and choose them from the list." };
  if (!isRelationship(relationship)) return { error: "Choose the relationship." };
  const sql = await getDb();
  const [p] = await sql<{ organizationId: string; hasAccount: boolean }[]>`
    select organization_id, exists (select 1 from admins a where a.profile_id = p.id) as has_account from profiles p where id = ${profileId}`;
  if (!p || p.organizationId !== r.family.organizationId) return { error: "Unknown record." };
  if (session.role !== "admin") {
    // Customers: their own record, or a person they manage in another of their families. Someone with their
    // own account joins with the invite link instead, so nobody's record is added without their consent.
    const own = profileId === session.profileId;
    const managed = !p.hasAccount && (await sql`select 1 from family_members m join families f on f.id = m.family_id where m.profile_id = ${profileId} and f.created_by = ${session.adminId} limit 1`).length > 0;
    if (!own && !managed) return { error: "This person has their own account: send them the invite link instead." };
  }
  const added = await sql`
    insert into family_members (family_id, profile_id, relationship, position)
    values (${familyId}, ${profileId}, ${relationship}, ${await nextPosition(familyId)})
    on conflict (family_id, profile_id) do nothing returning id`;
  if (!added.length) return { error: "That person is already in this family." };
  await audit(session, "family.member_added", { type: "family", id: familyId }, { profileId });
  refresh();
  return { ok: "Added to the family." };
}

/** Adds a new person: creates their own single record (owned by the family's organisation) and adds it. */
export async function addNewMember(familyId: string, _: FamilyFormState, form: FormData): Promise<FamilyFormState> {
  const r = await manageable(familyId);
  if ("error" in r) return r;
  const { session, family } = r;
  const fullName = text(form, "fullName", 160);
  const relationship = text(form, "relationship", 40) ?? "";
  const dateOfBirth = text(form, "dateOfBirth", 10);
  const passportExpiryDate = text(form, "passportExpiryDate", 10);
  if (!fullName) return { error: "Enter the person's full name." };
  if (!isRelationship(relationship)) return { error: "Choose the relationship." };
  if (dateOfBirth && !isDate(dateOfBirth)) return { error: "Date of birth is not a valid date." };
  if (passportExpiryDate && !isDate(passportExpiryDate)) return { error: "Passport expiry date is not a valid date." };
  const limit = await checkLimit(family.organizationId, "customers");
  if (limit) return { error: limit };
  const sql = await getDb();
  const position = await nextPosition(familyId);
  const profileId = await sql.begin(async (tx) => {
    const [p] = await tx<{ id: string }[]>`
      insert into profiles (full_name, date_of_birth, sex, nationality, passport_number, passport_expiry_date, organization_id)
      values (${fullName}, ${dateOfBirth}, ${text(form, "sex", 20)}, ${text(form, "nationality", 80)},
              ${text(form, "passportNumber", 30)?.toUpperCase() ?? null}, ${passportExpiryDate}, ${family.organizationId})
      returning id`;
    await tx`insert into family_members (family_id, profile_id, relationship, position) values (${familyId}, ${p.id}, ${relationship}, ${position})`;
    return p.id;
  });
  await audit(session, "family.member_created", { type: "family", id: familyId }, { profileId });
  await flash(`${fullName} added. Now fill in their trips, visas and hotels.`);
  redirect(`/family/${familyId}/members/${profileId}`);
}

export async function setRelationship(familyId: string, memberId: string, form: FormData) {
  const r = await manageable(familyId);
  if ("error" in r || !isUuid(memberId)) return;
  const relationship = text(form, "relationship", 40) ?? "";
  if (!isRelationship(relationship)) return;
  const sql = await getDb();
  await sql`update family_members set relationship = ${relationship} where id = ${memberId} and family_id = ${familyId}`;
  refresh();
}

/** Moves a member one place up or down on the family card. */
export async function moveMember(familyId: string, memberId: string, direction: "up" | "down") {
  const r = await manageable(familyId);
  if ("error" in r || !isUuid(memberId)) return;
  const sql = await getDb();
  const rows = await sql<{ id: string }[]>`select id from family_members where family_id = ${familyId} order by position, added_at`;
  const i = rows.findIndex((m) => m.id === memberId);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= rows.length) return;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  await sql.begin(async (tx) => {
    for (const [n, m] of rows.entries()) await tx`update family_members set position = ${n} where id = ${m.id}`;
  });
  refresh();
}

/**
 * Takes a person out of the family. Their record stays, except a person the customer added themselves
 * (no sign-in of their own, in none of the customer's other families): asked to confirm, that record is deleted,
 * because nobody else could open it any more. A restore point is saved first.
 */
export async function removeMember(familyId: string, memberId: string) {
  const r = await manageable(familyId);
  if ("error" in r || !isUuid(memberId)) return;
  const { session } = r;
  const sql = await getDb();
  const [m] = await sql<{ profileId: string; fullName: string; hasAccount: boolean; otherFamilies: number }[]>`
    select m.profile_id, p.full_name,
           exists (select 1 from admins a where a.profile_id = p.id) as has_account,
           (select count(*)::int from family_members o join families f on f.id = o.family_id
             where o.profile_id = m.profile_id and o.family_id <> m.family_id and f.created_by = ${session.adminId}) as other_families
    from family_members m join profiles p on p.id = m.profile_id where m.id = ${memberId} and m.family_id = ${familyId}`;
  if (!m) return;
  const deleteRecord = session.role !== "admin" && !m.hasAccount && m.otherFamilies === 0 && m.profileId !== session.profileId;
  if (deleteRecord) {
    await saveRestorePoint(sql, { profileId: m.profileId }, `Family: removed ${m.fullName || "(no name)"} (with all trips, visas, hotels)`, session.email);
    await sql`delete from profiles where id = ${m.profileId}`;
  } else {
    await sql`delete from family_members where id = ${memberId}`;
  }
  await audit(session, "family.member_removed", { type: "family", id: familyId }, { profileId: m.profileId, recordDeleted: deleteRecord });
  await flash(deleteRecord ? `${m.fullName} removed, with their record.` : `${m.fullName} removed from the family. Their record is kept.`);
  refresh();
}

// ───────── family share link (view only) ─────────

/** Makes the family share link, or a new one (the old link stops working at once). */
export async function createFamilyShareLink(familyId: string) {
  const r = await manageable(familyId);
  if ("error" in r) return;
  const sql = await getDb();
  await sql`update families set share_token = ${randomBytes(32).toString("base64url")}, updated_at = now() where id = ${familyId}`;
  await audit(r.session, "family.share_link_created", { type: "family", id: familyId });
  refresh();
}

/** Turns family sharing off: the link stops working at once. */
export async function stopFamilyShareLink(familyId: string) {
  const r = await manageable(familyId);
  if ("error" in r) return;
  const sql = await getDb();
  await sql`update families set share_token = null, updated_at = now() where id = ${familyId}`;
  await audit(r.session, "family.share_link_stopped", { type: "family", id: familyId });
  refresh();
}

// ───────── invite link: people with their own account join themselves ─────────

export async function createInviteLink(familyId: string) {
  const r = await manageable(familyId);
  if ("error" in r) return;
  const sql = await getDb();
  await sql`update families set join_token = ${randomBytes(24).toString("base64url")}, updated_at = now() where id = ${familyId}`;
  refresh();
}

export async function stopInviteLink(familyId: string) {
  const r = await manageable(familyId);
  if ("error" in r) return;
  const sql = await getDb();
  await sql`update families set join_token = null, updated_at = now() where id = ${familyId}`;
  refresh();
}

/** The invited person (signed in to their own account) adds their own record to the family. */
export async function joinFamily(token: string, _: FamilyFormState, form: FormData): Promise<FamilyFormState> {
  const session = await requireAuth();
  if (session.role === "admin") return { error: "Sign in with the family member's own account to join." };
  if (!session.profileId) return { error: "Your account has no travel record yet." };
  const relationship = text(form, "relationship", 40) ?? "";
  if (!isRelationship(relationship)) return { error: "Choose how you are related." };
  const sql = await getDb();
  const [family] = await sql<{ id: string; name: string; organizationId: string }[]>`
    select id, name, organization_id from families where join_token = ${token.slice(0, 100)}`;
  if (!family) return { error: "This invite link is no longer valid. Ask for a new one." };
  // The record is only linked (it stays in the member's own account and organisation); nothing is copied.
  await sql`
    insert into family_members (family_id, profile_id, relationship, position)
    values (${family.id}, ${session.profileId}, ${relationship}, ${await nextPosition(family.id)})
    on conflict (family_id, profile_id) do nothing`;
  await audit(session, "family.joined", { type: "family", id: family.id });
  await flash(`You joined ${family.name}.`);
  redirect(`/family/${family.id}`);
}

/** A member with their own account leaves a family. Their record stays exactly as it is. */
export async function leaveFamily(familyId: string) {
  const session = await requireAuth();
  if (!isUuid(familyId) || !session.profileId) return;
  const sql = await getDb();
  await sql`delete from family_members where family_id = ${familyId} and profile_id = ${session.profileId}`;
  await audit(session, "family.left", { type: "family", id: familyId });
  await flash("You left the family. Your record is kept.");
  redirect("/account");
}
