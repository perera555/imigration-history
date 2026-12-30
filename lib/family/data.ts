import "server-only";
import { getDb } from "../db";
import { isUuid, type Profile, type Stay, type Trip, type Visa, getProfile, getStays, getTrips, getVisas } from "../data";
import { hasPermission, type Account } from "../session";

/**
 * Families: a separate layer on top of the single records. A family groups records (father, mother, children…);
 * it never changes them. Everything here only reads the single records.
 */

export { RELATIONSHIPS, isRelationship } from "./relationships";

export type FamilyRow = {
  id: string;
  organizationId: string;
  name: string;
  createdBy: string | null;
  joinToken: string | null;
  /** Family share link (view only). Show it only to people who manage the family. */
  shareToken: string | null;
  createdAt: Date;
};

export type FamilyMember = {
  memberId: string;
  profileId: string;
  relationship: string;
  position: number;
  /** The member has their own sign-in (linked with an invite): the family can see but not change their record. */
  hasOwnAccount: boolean;
  fullName: string;
  photo: string | null;
  dateOfBirth: string | null;
  sex: string | null;
  nationality: string | null;
  passportNumber: string | null;
  passportExpiryDate: string | null;
};

export type FamilySummary = FamilyRow & { memberCount: number; photos: string[]; owner: boolean };

/** What the signed-in account may do with a family. */
export type FamilyAccess = { view: boolean; manage: boolean; owner: boolean };

const NONE: FamilyAccess = { view: false, manage: false, owner: false };

export async function getFamily(id: string): Promise<FamilyRow | null> {
  if (!isUuid(id)) return null;
  const sql = await getDb();
  const [row] = await sql<FamilyRow[]>`select id, organization_id, name, created_by, join_token, share_token, created_at from families where id = ${id}`;
  return row ?? null;
}

/**
 * Staff of the family's organisation: view with customers.read, manage with customers.write.
 * Customers: the account that made the family manages it; a customer whose record is in it can view it.
 */
export async function familyAccess(session: Account | null, family: FamilyRow | null): Promise<FamilyAccess> {
  if (!session || !family) return NONE;
  if (session.role === "admin") {
    if (family.organizationId !== session.organizationId) return NONE;
    return { view: hasPermission(session, "customers.read"), manage: hasPermission(session, "customers.write"), owner: false };
  }
  if (family.createdBy === session.adminId) return { view: true, manage: true, owner: true };
  if (!session.profileId) return NONE;
  const sql = await getDb();
  const rows = await sql`select 1 from family_members where family_id = ${family.id} and profile_id = ${session.profileId}`;
  return rows.length ? { view: true, manage: false, owner: false } : NONE;
}

const SHARE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** The family a share link opens, or null when the link is unknown or sharing was turned off. */
export async function familyForShare(token: string | null | undefined): Promise<FamilyRow | null> {
  if (!token || !SHARE_TOKEN.test(token)) return null;
  const sql = await getDb();
  const [row] = await sql<FamilyRow[]>`
    select id, organization_id, name, created_by, join_token, share_token, created_at from families where share_token = ${token}`;
  return row ?? null;
}

/** Families the account can open: staff see their organisation's, customers the ones they made or are in. */
/** Families the account can open; `query` finds a family by its name, or a member's name or passport number. */
export async function listFamilies(session: Account, query = ""): Promise<FamilySummary[]> {
  const sql = await getDb();
  const staff = session.role === "admin";
  if (staff && !hasPermission(session, "customers.read")) return [];
  const q = query.trim().slice(0, 80);
  // Typed text is matched literally (% and _ are not wildcards).
  const like = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  const rows = await sql<(FamilyRow & { memberCount: number; photos: string[] | null })[]>`
    select f.id, f.organization_id, f.name, f.created_by, f.join_token, f.share_token, f.created_at,
           (select count(*)::int from family_members m where m.family_id = f.id) as member_count,
           (select array_agg(p.photo order by m.position, m.added_at) from family_members m join profiles p on p.id = m.profile_id
             where m.family_id = f.id and p.photo is not null) as photos
    from families f
    where ((${staff} and f.organization_id = ${session.organizationId})
       or (not ${staff} and (f.created_by = ${session.adminId}
           or exists (select 1 from family_members m where m.family_id = f.id and m.profile_id = ${session.profileId}))))
      and (${like}::text is null or f.name ilike ${like}
           or exists (select 1 from family_members m join profiles p on p.id = m.profile_id
                      where m.family_id = f.id
                        and (p.full_name ilike ${like} or p.passport_number ilike ${like}
                             or exists (select 1 from unnest(p.previous_passports) pp where pp ilike ${like}))))
    order by f.name`;
  return rows.map((r) => ({ ...r, photos: (r.photos ?? []).slice(0, 5), owner: r.createdBy === session.adminId }));
}

export async function getFamilyMembers(familyId: string): Promise<FamilyMember[]> {
  if (!isUuid(familyId)) return [];
  const sql = await getDb();
  return sql<FamilyMember[]>`
    select m.id as member_id, m.profile_id, m.relationship, m.position,
           exists (select 1 from admins a where a.profile_id = p.id) as has_own_account,
           p.full_name, p.photo, p.date_of_birth, p.sex, p.nationality, p.passport_number, p.passport_expiry_date
    from family_members m join profiles p on p.id = m.profile_id
    where m.family_id = ${familyId}
    order by m.position, m.added_at`;
}

export type MemberRecord = { member: FamilyMember; profile: Profile; trips: Trip[]; visas: Visa[]; stays: Stay[] };

/** Every member's full record (read only), for the family page. */
export async function getFamilyRecords(members: FamilyMember[]): Promise<MemberRecord[]> {
  const out = await Promise.all(
    members.map(async (member) => {
      const [profile, trips, visas, stays] = await Promise.all([
        getProfile(member.profileId),
        getTrips(member.profileId),
        getVisas(member.profileId),
        getStays(member.profileId),
      ]);
      return profile ? { member, profile, trips, visas, stays } : null;
    }),
  );
  return out.filter((r): r is MemberRecord => r !== null);
}

/**
 * Records a customer may open because of their families (used by the record permission check):
 * - "read": any record in a family they made or are in;
 * - "write" / "documents": records in a family they made that have no sign-in of their own
 *   (people added by the family owner, e.g. children). Linked members keep editing their own record.
 */
export async function customerFamilyAccess(session: Account, profileId: string, need: "read" | "write" | "documents"): Promise<boolean> {
  if (session.role === "admin" || !isUuid(profileId)) return false;
  const sql = await getDb();
  if (need === "read") {
    const rows = await sql`
      select 1 from family_members m join families f on f.id = m.family_id
      where m.profile_id = ${profileId}
        and (f.created_by = ${session.adminId}
             or exists (select 1 from family_members me where me.family_id = f.id and me.profile_id = ${session.profileId}))
      limit 1`;
    return rows.length > 0;
  }
  const rows = await sql`
    select 1 from family_members m join families f on f.id = m.family_id
    where m.profile_id = ${profileId} and f.created_by = ${session.adminId}
      and not exists (select 1 from admins a where a.profile_id = ${profileId})
    limit 1`;
  return rows.length > 0;
}

/** Records that can be added to a family as "existing records". */
export async function addableRecords(session: Account, familyId: string): Promise<{ id: string; fullName: string; passportNumber: string | null }[]> {
  const sql = await getDb();
  if (session.role === "admin") {
    return sql`
      select p.id, p.full_name, p.passport_number from profiles p
      where p.organization_id = ${session.organizationId}
        and not exists (select 1 from family_members m where m.family_id = ${familyId} and m.profile_id = p.id)
      order by p.full_name limit 2000`;
  }
  // Customers: their own record, and people they manage in their other families.
  return sql`
    select p.id, p.full_name, p.passport_number from profiles p
    where p.organization_id = ${session.organizationId}
      and not exists (select 1 from family_members m where m.family_id = ${familyId} and m.profile_id = p.id)
      and (p.id = ${session.profileId}
           or (p.id in (select m.profile_id from family_members m join families f on f.id = m.family_id where f.created_by = ${session.adminId})
               and not exists (select 1 from admins a where a.profile_id = p.id)))
    order by p.full_name`;
}

export { familyTrips, travelledTogether, familyAlerts, type FamilyTrip, type TogetherTrip, type FamilyAlert } from "./logic";
