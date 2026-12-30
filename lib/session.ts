import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "./db";
import { SESSION_COOKIE, signSession, readSessionToken, type SessionPayload } from "./session-token";

const REMEMBER_AGE = 60 * 60 * 24 * 30; // "Remember me": 30 days
const SHORT_AGE = 60 * 60 * 12; // otherwise: 12 hours, cookie cleared when the browser closes

export type Account = SessionPayload & {
  role: "admin" | "user";
  profileId: string | null;
  name: string;
  /** Tenant: the organisation this account belongs to. All data access is limited to it. */
  organizationId: string;
  /** owner | admin | employee (role "admin"), customer (role "user"). */
  orgRole: "owner" | "admin" | "employee" | "customer";
  /** Employee permissions (owners and admins have every permission). */
  permissions: string[];
  /** Platform operator: central licensing dashboard and whole-database restore points. */
  isSuperAdmin: boolean;
};

const ORG_ROLES = ["owner", "admin", "employee", "customer"] as const;

export async function createSession(session: SessionPayload, remember = false) {
  // The session carries the account's current session_version: raising it ends every session.
  const sql = await getDb();
  const [row] = await sql<{ sessionVersion: number }[]>`select session_version from admins where id = ${session.adminId}`;
  const token = await signSession({ ...session, ver: row?.sessionVersion ?? 0 }, remember ? REMEMBER_AGE : SHORT_AGE);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...(remember ? { maxAge: REMEMBER_AGE } : {}),
  });
}

export async function deleteSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Verifies the cookie AND loads the account (role, linked profile) from the database. */
export async function getSession(): Promise<Account | null> {
  const session = await readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const sql = await getDb();
  const [row] = await sql<
    {
      role: string;
      profileId: string | null;
      name: string;
      email: string;
      organizationId: string;
      orgRole: string;
      permissions: string[];
      isSuperAdmin: boolean;
      orgStatus: string;
      sessionVersion: number;
    }[]
  >`
    select a.role, a.profile_id, a.name, a.email, a.organization_id, a.org_role, a.permissions, a.is_super_admin,
           a.session_version, o.status as org_status
    from admins a join organizations o on o.id = a.organization_id
    where a.id = ${session.adminId}`;
  if (!row) return null;
  // Ended by "sign out everywhere" or a password change on another device.
  if ((session.ver ?? 0) !== row.sessionVersion) return null;
  // A suspended organisation can't be used (its data is kept). The platform operator is never locked out.
  if (row.orgStatus !== "active" && !row.isSuperAdmin) return null;
  const role = row.role === "user" ? "user" : "admin";
  const orgRole = (ORG_ROLES as readonly string[]).includes(row.orgRole) ? (row.orgRole as Account["orgRole"]) : role === "user" ? "customer" : "employee";
  return {
    adminId: session.adminId,
    email: row.email,
    ver: row.sessionVersion,
    name: row.name,
    role,
    profileId: row.profileId,
    organizationId: row.organizationId,
    // A "user" account is always a customer, whatever the column says.
    orgRole: role === "user" ? "customer" : orgRole === "customer" ? "employee" : orgRole,
    permissions: row.permissions ?? [],
    isSuperAdmin: row.isSuperAdmin,
  };
}

/** Any signed-in account (admin or user). */
export async function requireAuth(): Promise<Account> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/** Admins only; signed-out visitors go to the admin sign-in, users to their own account page. */
export async function requireAdmin(): Promise<Account> {
  const session = await getSession();
  if (!session) redirect("/login?as=admin");
  // A signed-in user opening the admin panel gets the admin sign-in (to switch account).
  if (session.role !== "admin") redirect("/login?as=admin");
  return session;
}

/** Owners and admins of the organisation (not employees): accounts, settings, billing. */
export async function requireOrgAdmin(): Promise<Account> {
  const session = await requireAdmin();
  if (session.orgRole !== "owner" && session.orgRole !== "admin") redirect("/admin");
  return session;
}

/** The platform operator only (central licensing, whole-database restore points). */
export async function requireSuperAdmin(): Promise<Account> {
  const session = await requireAdmin();
  if (!session.isSuperAdmin) redirect("/admin");
  return session;
}

/** True when the account has a permission (owners and admins have all; customers none). */
export function hasPermission(session: Account, permission: string) {
  if (session.role !== "admin") return false;
  if (session.orgRole === "owner" || session.orgRole === "admin") return true;
  return session.permissions.includes(permission);
}

/** What is being done with a traveller's record (employees need the matching permission). */
export type ProfileNeed = "read" | "write" | "documents";
const NEED_PERMISSION: Record<ProfileNeed, string> = { read: "customers.read", write: "customers.write", documents: "documents.read" };

/** Admins and employees open the profiles of their own organisation; users only their own profile. */
export async function requireProfileAccess(profileId: string, need: ProfileNeed = "read"): Promise<Account> {
  const session = await requireAuth();
  if (!(await canAccessProfile(session, profileId, need))) redirect(session.role === "admin" ? "/admin" : "/account");
  return session;
}

/**
 * Tenant isolation: the profile must belong to the account's organisation (admins / employees),
 * or be the account's own profile (users). Unknown ids are never accessible.
 */
export async function canAccessProfile(session: Account, profileId: string | null | undefined, need: ProfileNeed = "read"): Promise<boolean> {
  if (!profileId) return false;
  if (session.role !== "admin") {
    if (session.profileId === profileId) return true;
    // Family part (separate): records in the customer's families. Customers without a family are unaffected.
    const { customerFamilyAccess } = await import("./family/data");
    return customerFamilyAccess(session, profileId, need);
  }
  // Employees: only what their permissions allow (owners and admins have every permission).
  if (!hasPermission(session, NEED_PERMISSION[need]) || (need === "write" && !hasPermission(session, "customers.read"))) return false;
  const sql = await getDb();
  const rows = await sql`select 1 from profiles where id = ${profileId}::uuid and organization_id = ${session.organizationId}::uuid`.catch(
    () => [],
  );
  return rows.length > 0;
}

/** Admins (not users) of the profile's organisation — e.g. deleting records. */
export async function requireAdminForProfile(profileId: string | null | undefined): Promise<Account> {
  const session = await requireAdmin();
  if (!(await canAccessProfile(session, profileId, "write"))) redirect("/admin");
  return session;
}
