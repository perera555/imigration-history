"use server";

import { scanChecks } from "./scan-checks";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { ensureFirstAdmin, getDb } from "./db";
import { isUuid } from "./data";
import { isCountryCode } from "./countries";
import {
  canAccessProfile,
  createSession,
  requireAdminForProfile,
  requireOrgAdmin,
  getSession,
  hasPermission,
  deleteSession,
  requireAdmin,
  requireAuth,
  requireProfileAccess,
} from "./session";
import { hashPassword, newResetToken, sha256, validatePassword, verifyPassword } from "./password";
import { sendEmail } from "./email";
import { saveRestorePoint } from "./backup";
import { flash } from "./flash";
import { audit } from "./audit";
import { allow, clientIp, resetLimit } from "./rate-limit";
import { MFA_COOKIE, readMfaToken, signMfaToken } from "./session-token";
import { open as openSecret } from "./secret-box";
import { hashBackupCode, verifyTotp } from "./totp";
import { DEFAULT_ORGANIZATION_ID, PERMISSIONS } from "./tenancy";
import { checkLimit } from "./licensing";

export type FormState = { error?: string; ok?: string } | undefined;

const MAX_PREVIOUS_PASSPORTS = 10;

const text = (form: FormData, key: string, max = 500) => {
  const value = String(form.get(key) ?? "").trim();
  return value ? value.slice(0, max) : null;
};
const isDate = (v: string | null) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

// ---------------- auth ----------------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// A real hash so failed logins for unknown emails take the same time as known ones.
const DUMMY_HASH =
  "scrypt$00000000000000000000000000000000$" + "0".repeat(128);

type AdminRow = { id: string; email: string; passwordHash: string; role: string; name: string; organizationId: string };

/** Wrong passwords in a row before the account is locked for LOCK_MINUTES. */
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const remember = form.get("remember") === "on";
  if (!email || !password) return { error: "Enter your email and password." };

  // Rate limits: per address and per email (shared by every server instance).
  const ip = clientIp(await headers());
  if (!(await allow(`login:ip:${ip}`, 30, 15 * 60)) || !(await allow(`login:email:${email}`, 10, 15 * 60))) {
    return { error: "Too many sign-in attempts. Please wait 15 minutes and try again." };
  }

  const sql = await getDb();
  await ensureFirstAdmin(sql); // recreates the owner account if no admin exists
  const [admin] = await sql<(AdminRow & { lockedUntil: Date | null; totpEnabled: boolean })[]>`
    select id, email, password_hash, role, name, locked_until, totp_enabled, organization_id from admins where email = ${email}`;
  const ok = await verifyPassword(password, admin?.passwordHash ?? DUMMY_HASH);
  if (admin?.lockedUntil && admin.lockedUntil > new Date()) {
    return { error: `This account is locked for a few minutes after too many wrong passwords. Try again after ${admin.lockedUntil.toISOString().slice(11, 16)} UTC.` };
  }
  if (!admin || !ok) {
    if (admin) {
      const [r] = await sql<{ failedLogins: number }[]>`update admins set failed_logins = failed_logins + 1 where id = ${admin.id} returning failed_logins`;
      if (r.failedLogins >= MAX_FAILED_LOGINS) {
        await sql`update admins set failed_logins = 0, locked_until = now() + make_interval(mins => ${LOCK_MINUTES}) where id = ${admin.id}`;
        await audit({ adminId: admin.id, email: admin.email, organizationId: admin.organizationId }, "login.locked");
      }
      await audit({ adminId: admin.id, email: admin.email, organizationId: admin.organizationId }, "login.failed");
    }
    return { error: "Incorrect email or password." };
  }
  await sql`update admins set failed_logins = 0, locked_until = null where id = ${admin.id}`;

  // Two-factor accounts: the password alone isn't enough; the code is asked on the next page.
  if (admin.totpEnabled) {
    (await cookies()).set(MFA_COOKIE, await signMfaToken(admin.id, remember), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 300,
    });
    redirect("/login/verify");
  }
  await finishSignIn(admin, remember);
}

/** Second sign-in step: a code from the authenticator app, or a one-time backup code. */
export async function verifyTwoFactor(_: FormState, form: FormData): Promise<FormState> {
  const jar = await cookies();
  const pending = await readMfaToken(jar.get(MFA_COOKIE)?.value);
  if (!pending) return { error: "This sign-in has expired. Please sign in again." };
  if (!(await allow(`mfa:${pending.adminId}`, 6, 5 * 60))) return { error: "Too many attempts. Please wait 5 minutes and sign in again." };
  const code = String(form.get("code") ?? "").trim();
  const sql = await getDb();
  const [admin] = await sql<(AdminRow & { totpSecret: string | null; totpBackupCodes: string[] })[]>`
    select id, email, role, name, organization_id, totp_secret, totp_backup_codes from admins where id = ${pending.adminId} and totp_enabled`;
  if (!admin) return { error: "This sign-in has expired. Please sign in again." };
  const secret = admin.totpSecret ? openSecret(admin.totpSecret) : null;
  let ok = !!secret && verifyTotp(secret, code);
  if (!ok && code.length >= 8) {
    // A backup code works once.
    const hash = hashBackupCode(code);
    if (admin.totpBackupCodes.includes(hash)) {
      await sql`update admins set totp_backup_codes = array_remove(totp_backup_codes, ${hash}) where id = ${admin.id}`;
      await audit({ adminId: admin.id, email: admin.email, organizationId: admin.organizationId }, "login.backup_code_used");
      ok = true;
    }
  }
  if (!ok) {
    await audit({ adminId: admin.id, email: admin.email, organizationId: admin.organizationId }, "login.2fa_failed");
    return { error: "That code is not right. Check the time on your phone and try the newest code." };
  }
  jar.delete(MFA_COOKIE);
  await finishSignIn(admin, pending.remember);
}

async function finishSignIn(admin: AdminRow, remember: boolean) {
  const sql = await getDb();
  await sql`update admins set last_login_at = now() where id = ${admin.id}`;
  await resetLimit(`login:email:${admin.email}`);
  await createSession({ adminId: admin.id, email: admin.email }, remember);
  await audit({ adminId: admin.id, email: admin.email, organizationId: admin.organizationId }, "login.success");
  await flash(`Signed in as ${admin.name || admin.email}${admin.role === "admin" ? " (admin)" : ""}`, "info");
  redirect(admin.role === "admin" ? "/admin" : "/account");
}

/** Public sign-up: creates a user account plus their own empty travel record. */
export async function register(_: FormState, form: FormData): Promise<FormState> {
  const name = text(form, "name", 160);
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const confirmPassword = String(form.get("confirmPassword") ?? "");
  if (!name) return { error: "Enter your full name." };
  if (!EMAIL_RE.test(email)) return { error: "Enter a valid email address." };
  const problem = validatePassword(password);
  if (problem) return { error: problem };
  if (password !== confirmPassword) return { error: "Passwords do not match." };

  const sql = await getDb();
  const passwordHash = await hashPassword(password);
  // SIGNUP_MODE=own-organization (commercial): every sign-up gets its own private organisation (Free plan).
  // Otherwise (default, as before): new accounts join the original organisation as its users.
  const ownOrganization = process.env.SIGNUP_MODE === "own-organization";
  const accountId = await sql.begin(async (tx) => {
    const exists = await tx`select 1 from admins where email = ${email}`;
    if (exists.length) return null;
    const organizationId = ownOrganization
      ? (
          await tx<{ id: string }[]>`insert into organizations (name, slug, kind)
            values (${name}, ${`u-${crypto.randomUUID().slice(0, 12)}`}, 'individual') returning id`
        )[0].id
      : DEFAULT_ORGANIZATION_ID;
    const [profile] = await tx<{ id: string }[]>`
      insert into profiles (full_name, email, organization_id) values (${name}, ${email}, ${organizationId}) returning id`;
    const [account] = await tx<{ id: string }[]>`
      insert into admins (email, name, password_hash, role, profile_id, organization_id, org_role)
      values (${email}, ${name}, ${passwordHash}, 'user', ${profile.id}, ${organizationId}, 'customer') returning id`;
    return account.id;
  });
  if (!accountId) return { error: "An account with that email already exists. Sign in instead." };

  await createSession({ adminId: accountId, email }, true);
  await flash(`Account created. Welcome, ${name}!`);
  redirect("/account?welcome=1");
}

/** Change the signed-in account's own password. */
export async function changeOwnPassword(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireAuth();
  const current = String(form.get("currentPassword") ?? "");
  const password = String(form.get("password") ?? "");
  const problem = validatePassword(password);
  if (problem) return { error: problem };
  const sql = await getDb();
  const [row] = await sql<{ passwordHash: string }[]>`select password_hash from admins where id = ${session.adminId}`;
  if (!row || !(await verifyPassword(current, row.passwordHash))) return { error: "Current password is incorrect." };
  // A new password ends every other session; this device stays signed in.
  await sql`update admins set password_hash = ${await hashPassword(password)}, session_version = session_version + 1 where id = ${session.adminId}`;
  await createSession({ adminId: session.adminId, email: session.email }, true);
  await audit(session, "password.changed");
  return { ok: "Password changed. Other devices were signed out." };
}

export async function logout() {
  const current = await getSession().catch(() => null);
  if (current) await audit(current, "logout");
  await deleteSession();
  await flash("Signed out successfully", "info");
  // ?signedout=1 makes the browser remove records saved for offline use on this device.
  redirect("/login?signedout=1");
}

/** "Sign out and create a new account" on the Create account page. */
export async function logoutToRegister() {
  await deleteSession();
  await flash("Signed out. Now create the new account.", "info");
  redirect("/register?signedout=1");
}

export async function forgotPassword(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: "Enter a valid email address." };
  const generic = { ok: "If that email has an account, a reset link has been sent. It expires in 1 hour." };

  const sql = await getDb();
  const [admin] = await sql<{ id: string }[]>`select id from admins where email = ${email}`;
  if (!admin) return generic;

  const { token, tokenHash } = newResetToken();
  await sql`delete from password_resets where admin_id = ${admin.id} or expires_at < now()`;
  await sql`insert into password_resets (token_hash, admin_id, expires_at)
            values (${tokenHash}, ${admin.id}, now() + interval '1 hour')`;

  const h = await headers();
  const origin =
    process.env.APP_URL ||
    h.get("origin") ||
    `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const link = `${origin.replace(/\/$/, "")}/reset-password?token=${token}`;

  const sent = await sendEmail(
    email,
    "Reset your Immigration History password",
    `<div style="font-family:system-ui,sans-serif;max-width:480px">
      <h2 style="color:#0b1f3a">Reset your password</h2>
      <p>Someone asked to reset the password for your Immigration History account.</p>
      <p><a href="${link}" style="display:inline-block;background:#0b1f3a;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none">Choose a new password</a></p>
      <p style="color:#666;font-size:13px">This link expires in 1 hour. If you didn't ask for this, ignore this email.</p>
    </div>`,
  );
  if (!sent) {
    if (process.env.NODE_ENV !== "production") console.log(`[dev] Password reset link for ${email}: ${link}`);
    return {
      error:
        "Email sending is not set up on this server (RESEND_API_KEY missing). Ask an admin to reset your password from the admin panel.",
    };
  }
  return generic;
}

export async function resetPassword(token: string, _: FormState, form: FormData): Promise<FormState> {
  const password = String(form.get("password") ?? "");
  const confirmPassword = String(form.get("confirmPassword") ?? "");
  const problem = validatePassword(password);
  if (problem) return { error: problem };
  if (password !== confirmPassword) return { error: "Passwords do not match." };

  const sql = await getDb();
  const [reset] = await sql<{ adminId: string }[]>`
    update password_resets set used_at = now()
    where token_hash = ${sha256(token)} and used_at is null and expires_at > now()
    returning admin_id`;
  if (!reset) return { error: "This reset link is invalid or has expired. Request a new one." };

  await sql`update admins set password_hash = ${await hashPassword(password)} where id = ${reset.adminId}`;
  await sql`delete from password_resets where admin_id = ${reset.adminId}`;
  redirect("/login?reset=1");
}

// ---------------- admins ----------------

/** What a new employee may do until an admin changes it. */
const DEFAULT_EMPLOYEE_PERMISSIONS = ["customers.read", "customers.write", "documents.read", "documents.write", "reports.read"];

/** The account is in the same organisation, and only the owner may change the owner's account. */
async function canManageAccount(session: Awaited<ReturnType<typeof requireOrgAdmin>>, accountId: string) {
  const sql = await getDb();
  const [target] = await sql<{ orgRole: string }[]>`select org_role from admins
    where id = ${accountId} and organization_id = ${session.organizationId}`;
  if (!target) return false;
  return target.orgRole !== "owner" || session.orgRole === "owner";
}

export async function addAdmin(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireOrgAdmin(); // owners / admins of the organisation (not employees)
  const name = text(form, "name", 100) ?? "";
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!EMAIL_RE.test(email)) return { error: "Enter a valid email address." };
  const problem = validatePassword(password);
  if (problem) return { error: problem };

  // admin = organisation admin; employee = staff with limited permissions; user = customer (own record only).
  const kind = form.get("role") === "admin" ? "admin" : form.get("role") === "employee" ? "employee" : "user";
  const role = kind === "user" ? "user" : "admin";
  const orgRole = kind === "user" ? "customer" : kind;
  const permissions = kind === "employee" ? DEFAULT_EMPLOYEE_PERMISSIONS : [];
  if (role === "user" && !name) return { error: "Enter the user's full name (it starts their travel record)." };

  const overLimit = (await checkLimit(session.organizationId, "users")) ?? (role === "user" ? await checkLimit(session.organizationId, "customers") : null);
  if (overLimit) return { error: overLimit };

  const sql = await getDb();
  const passwordHash = await hashPassword(password);
  const created = await sql.begin(async (tx) => {
    if ((await tx`select 1 from admins where email = ${email}`).length) return false;
    // A user gets their own empty travel record, like signing up themselves.
    const profileId =
      role === "user"
        ? (await tx<{ id: string }[]>`insert into profiles (full_name, email, organization_id)
            values (${name}, ${email}, ${session.organizationId}) returning id`)[0].id
        : null;
    await tx`insert into admins (email, name, password_hash, role, profile_id, organization_id, org_role, permissions)
      values (${email}, ${name}, ${passwordHash}, ${role}, ${profileId}, ${session.organizationId}, ${orgRole}, ${permissions})`;
    return true;
  });
  if (!created) return { error: "An account with that email already exists." };
  await audit(session, "account.created", { type: "account" }, { kind });
  const what = kind === "admin" ? "Admin" : kind === "employee" ? "Employee" : "User";
  await flash(`${what} account for ${email} created successfully`);
  refresh();
  return { ok: `${what} account ${email} created. They can sign in with this email and password.` };
}

export async function setAdminPassword(adminId: string, _: FormState, form: FormData): Promise<FormState> {
  const session = await requireOrgAdmin();
  if (!isUuid(adminId)) return { error: "Unknown admin." };
  if (!(await canManageAccount(session, adminId))) return { error: "Admin not found." };
  const password = String(form.get("password") ?? "");
  const problem = validatePassword(password);
  if (problem) return { error: problem };
  const sql = await getDb();
  const rows = await sql`update admins set password_hash = ${await hashPassword(password)}, session_version = session_version + 1,
      failed_logins = 0, locked_until = null
    where id = ${adminId} and organization_id = ${session.organizationId} returning id`;
  if (!rows.length) return { error: "Admin not found." };
  await audit(session, "password.reset_by_admin", { type: "account", id: adminId });
  await flash("Password updated successfully");
  return { ok: "Password updated." };
}

/** Which parts of the business an employee may use. Owners / admins of the organisation only. */
export async function setEmployeePermissions(accountId: string, _: FormState, form: FormData): Promise<FormState> {
  const session = await requireOrgAdmin();
  if (!isUuid(accountId) || !(await canManageAccount(session, accountId))) return { error: "Account not found." };
  const wanted = form.getAll("permissions").map(String).filter((p) => p in PERMISSIONS);
  const sql = await getDb();
  const rows = await sql`update admins set permissions = ${wanted}
    where id = ${accountId} and organization_id = ${session.organizationId} and org_role = 'employee' returning id`;
  if (!rows.length) return { error: "Only employees have permissions to set." };
  await audit(session, "account.permissions_changed", { type: "account", id: accountId }, { permissions: wanted });
  refresh();
  return { ok: "Permissions saved." };
}

export async function deleteAdmin(adminId: string) {
  const session = await requireOrgAdmin();
  if (!isUuid(adminId) || adminId === session.adminId) return; // can't remove yourself
  if (!(await canManageAccount(session, adminId))) return;
  const sql = await getDb();
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(724520)`;
    const [target] = await tx<{ role: string }[]>`select role from admins where id = ${adminId}`;
    if (!target) return;
    const [{ count }] = await tx<{ count: number }[]>`select count(*)::int as count from admins
      where role = 'admin' and org_role in ('owner', 'admin') and organization_id = ${session.organizationId}`;
    // Users can always be removed; an admin only while another admin remains.
    if (target.role !== "admin" || count > 1) {
      await saveRestorePoint(tx, { adminId }, "Removed an account", session.email);
      await tx`delete from admins where id = ${adminId}`;
      await audit(session, "account.deleted", { type: "account", id: adminId });
    }
  });
  await flash("Account removed successfully");
  refresh();
}

// ---------------- profiles ----------------

const MAX_PHOTO_CHARS = 900_000; // ~650 KB image; the client resizes well below this

function readProfile(form: FormData) {
  const fullName = text(form, "fullName", 160);
  const dateOfBirth = text(form, "dateOfBirth", 10);
  const email = text(form, "email", 200);
  const photo = text(form, "photo", MAX_PHOTO_CHARS + 1);
  const previousPassports = form
    .getAll("previousPassports")
    .flatMap((v) => String(v).split(/[\s,;]+/))
    .map((p) => p.trim().toUpperCase().slice(0, 30))
    .filter(Boolean)
    .slice(0, MAX_PREVIOUS_PASSPORTS);

  if (!fullName) return { error: "Full name is required." } as const;
  if (dateOfBirth && !isDate(dateOfBirth)) return { error: "Date of birth is not a valid date." } as const;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Email address looks invalid." } as const;
  if (photo && (!photo.startsWith("data:image/") || photo.length > MAX_PHOTO_CHARS)) {
    return { error: "Photo must be an image under ~650 KB." } as const;
  }
  const passportIssueDate = text(form, "passportIssueDate", 10);
  const passportExpiryDate = text(form, "passportExpiryDate", 10);
  if (passportIssueDate && !isDate(passportIssueDate)) return { error: "Passport issue date is not valid." } as const;
  if (passportExpiryDate && !isDate(passportExpiryDate)) return { error: "Passport expiry date is not valid." } as const;
  if (passportIssueDate && passportExpiryDate && passportExpiryDate <= passportIssueDate) {
    return { error: "Passport expiry date must be after the issue date." } as const;
  }

  return {
    values: {
      fullName,
      dateOfBirth,
      sex: text(form, "sex", 20),
      nationality: text(form, "nationality", 80),
      nationalId: text(form, "nationalId", 40)?.toUpperCase() ?? null,
      address: text(form, "address", 400),
      phone: text(form, "phone", 40),
      email,
      email2: text(form, "email2", 200),
      whatsapp: text(form, "whatsapp", 40),
      phone2: text(form, "phone2", 40),
      citizenship: text(form, "citizenship", 80),
      otherCitizenship: text(form, "otherCitizenship", 160),
      tin: text(form, "tin", 40)?.toUpperCase() ?? null,
      passportNumber: text(form, "passportNumber", 30)?.toUpperCase() ?? null,
      passportIssueDate,
      passportExpiryDate,
      previousPassports,
      photo,
    },
  } as const;
}

export async function createProfile(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireAdmin();
  if (!hasPermission(session, "customers.write")) return { error: "You don't have permission to add customers." };
  const parsed = readProfile(form);
  if ("error" in parsed) return { error: parsed.error };
  const limit = await checkLimit(session.organizationId, "customers");
  if (limit) return { error: limit };
  const sql = await getDb();
  const [row] = await sql<{ id: string }[]>`insert into profiles ${sql({ ...parsed.values, organizationId: session.organizationId })} returning id`;
  await flash(`Record for ${parsed.values.fullName} created`);
  redirect(`/admin/profiles/${row.id}?created=1`);
}

export async function updateProfile(id: string, _: FormState, form: FormData): Promise<FormState> {
  if (!isUuid(id)) return { error: "Unknown profile." };
  await requireProfileAccess(id, "write");
  const parsed = readProfile(form);
  if ("error" in parsed) return { error: parsed.error };
  const sql = await getDb();
  const values = parsed.values;
  await sql`update profiles set ${sql(values)}, updated_at = now() where id = ${id}`;
  await flash("Travel card saved successfully");
  refresh();
  return { ok: "Profile saved." };
}

export async function deleteProfile(id: string) {
  if (!isUuid(id)) return;
  const session = await requireAdminForProfile(id); // admins of the profile's own organisation only
  const sql = await getDb();
  const [p] = await sql<{ fullName: string }[]>`select full_name from profiles where id = ${id}`;
  if (!p) return;
  await saveRestorePoint(sql, { profileId: id }, `Deleted traveller ${p.fullName || "(no name)"} (with all trips, visas, boarding passes)`, session.email);
  await sql`delete from profiles where id = ${id}`;
  await audit(session, "profile.deleted", { type: "profile", id });
  await flash(`Record of ${p.fullName || "traveller"} deleted successfully`);
  redirect("/admin");
}

// ---------------- trips ----------------

function readTrip(form: FormData) {
  const countryCode = text(form, "countryCode", 2)?.toUpperCase() ?? null;
  const departureDate = text(form, "departureDate", 10);
  const returnDate = text(form, "returnDate", 10);

  if (!countryCode || !isCountryCode(countryCode)) return { error: "Please choose a country." } as const;
  if (!isDate(departureDate)) return { error: "Departure date is required." } as const;
  if (returnDate && !isDate(returnDate)) return { error: "Return date is not a valid date." } as const;
  if (returnDate && departureDate && returnDate < departureDate) {
    return { error: "Return date cannot be before the departure date." } as const;
  }

  return {
    values: {
      countryCode,
      city: text(form, "city", 120),
      departureDate: departureDate!,
      returnDate,
      purpose: text(form, "purpose", 200) ?? "",
      passportNumber: text(form, "passportNumber", 30)?.toUpperCase() ?? null,
      notes: text(form, "notes", 1000),
    },
  } as const;
}

export async function addTrip(profileId: string, _: FormState, form: FormData): Promise<FormState> {
  if (!isUuid(profileId)) return { error: "Unknown profile." };
  await requireProfileAccess(profileId, "write");
  const parsed = readTrip(form);
  if ("error" in parsed) return { error: parsed.error };
  const sql = await getDb();
  const { countryCode, departureDate, returnDate } = parsed.values;
  const dup = await sql`
    select 1 from trips where profile_id = ${profileId} and trim(country_code) = ${countryCode}
      and departure_date = ${departureDate} and return_date is not distinct from ${returnDate}`;
  if (dup.length) return { error: "This visit is already in the record." };
  await sql`insert into trips ${sql({ ...parsed.values, profileId })}`;
  await flash("Visit added successfully");
  refresh();
  return { ok: "Trip added." };
}

export async function updateTrip(tripId: string, _: FormState, form: FormData): Promise<FormState> {
  const session = await requireAuth(); // users: own record only (checked below)
  if (!isUuid(tripId)) return { error: "Unknown trip." };
  const parsed = readTrip(form);
  if ("error" in parsed) return { error: parsed.error };
  const sql = await getDb();
  const [owner] = await sql<{ profileId: string }[]>`select profile_id from trips where id = ${tripId}`;
  if (!owner || !(await canAccessProfile(session, owner.profileId, "write"))) return { error: "Trip not found." };
  const [row] = await sql<{ profileId: string }[]>`
    update trips set ${sql(parsed.values)} where id = ${tripId} returning profile_id`;
  if (!row) return { error: "Trip not found." };
  await flash("Visit saved successfully");
  await sql`update profiles set updated_at = now() where id = ${row.profileId}`;
  redirect(`/admin/profiles/${row.profileId}#trips`);
}

// ---------------- import from document ----------------

export type ImportTrip = {
  /** Existing trip id when editing (Update form); absent for new visits. */
  id?: string | null;
  countryCode: string;
  city: string | null;
  departureDate: string;
  returnDate: string | null;
  purpose: string;
  passportNumber: string | null;
  notes: string | null;
  /** Hotel / Airbnb home stayed on this visit, e.g. "PJ Watergate". */
  stayedAt?: string | null;
  stayedAddress?: string | null;
  /**
   * Every hotel of this visit with its own dates (e.g. Hotel A 19–21, Hotel B 21–24). Saved as the visit's
   * stays. Absent = leave the visit's stays as they are.
   */
  hotels?: VisitHotel[];
};
export type VisitHotel = { stayId?: string | null; name: string; address?: string | null; checkIn?: string | null; checkOut?: string | null };
export type ImportProfile = {
  fullName: string | null;
  dateOfBirth: string | null;
  sex: string | null;
  nationality: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  passportNumber: string | null;
  previousPassports: string[];
  photo?: string | null;
  nationalId?: string | null;
  passportIssueDate?: string | null;
  passportExpiryDate?: string | null;
  email2?: string | null;
  whatsapp?: string | null;
  phone2?: string | null;
  citizenship?: string | null;
  otherCitizenship?: string | null;
  tin?: string | null;
};
export type ExtractState =
  | { error: string }
  | { ok: true; profile: ImportProfile; trips: ImportTrip[]; issues: string[] }
  | undefined;

const ALLOWED_DOC_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif"];
const MAX_DOC_BYTES = 10 * 1024 * 1024;

export async function readDocument(_: ExtractState, form: FormData): Promise<ExtractState> {
  await requireAuth();
  const file = form.get("document");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a PDF or image to upload." };
  if (!ALLOWED_DOC_TYPES.includes(file.type)) return { error: "Upload a PDF, PNG, JPG or WEBP file." };
  if (file.size > MAX_DOC_BYTES) return { error: "File is too large (max 10 MB)." };
  const bytes = Buffer.from(await file.arrayBuffer());
  const isPdf = file.type === "application/pdf";

  // 1. Table-style PDFs are read directly (free, no AI key needed).
  if (isPdf) {
    try {
      const { parseHistoryPdf } = await import("./pdf-table");
      const parsed = await parseHistoryPdf(new Uint8Array(bytes));
      if (parsed.trips.length) return { ok: true, profile: parsed.profile, trips: parsed.trips, issues: [...parsed.issues, ...scanChecks(parsed.profile, parsed.trips)] };
    } catch (error) {
      if (!(error instanceof Error && error.message === "NO_TABLE")) console.error("PDF table reading failed:", error);
    }
  }

  // 2. Other documents (photos, letters, scanned PDFs) need the optional AI reader.
  if (!process.env.ANTHROPIC_API_KEY) {
    return {
      error: isPdf
        ? "Couldn't find a travel table in this PDF (it needs columns like Country, Departure Date, Return Date, Purpose). Please enter the data in the form below."
        : "Photos can't be read automatically on this server yet. Upload the PDF version, or enter the data in the form below.",
    };
  }
  try {
    const { extractFromDocument } = await import("./extract");
    const data = await extractFromDocument(bytes, file.type);
    const trips = data.trips.map((t) => ({ ...t, countryCode: t.countryCode.toUpperCase() }));
    return { ok: true, profile: data.profile, trips, issues: [...data.issues, ...scanChecks(data.profile, trips)] };
  } catch (error) {
    console.error("Document extraction failed:", error);
    return { error: "Could not read this document. Try a clearer PDF or photo, or enter the data manually." };
  }
}

/** True when the AI reader is set up on this server (ANTHROPIC_API_KEY). */
export async function aiReaderReady(): Promise<boolean> {
  await requireAuth();
  return !!process.env.ANTHROPIC_API_KEY;
}

/**
 * Reads a document sent as page images (made small in the browser, so any size of file works on the
 * live server). Returns { ai: false } when the AI reader isn't set up, so the browser reads it for free.
 */
export async function readDocumentPages(form: FormData): Promise<ExtractState | { ai: false }> {
  await requireAuth();
  if (!process.env.ANTHROPIC_API_KEY) return { ai: false };
  const files = form.getAll("page").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "Choose a PDF or photo to upload." };
  if (files.length > 12 || files.some((f) => !ALLOWED_DOC_TYPES.includes(f.type)) || files.reduce((n, f) => n + f.size, 0) > MAX_DOC_BYTES) {
    return { error: "This document is too big to read in one go. Upload the pages with the details (up to 12)." };
  }
  try {
    const { extractFromPages } = await import("./extract");
    const pages = await Promise.all(files.map(async (f) => ({ bytes: Buffer.from(await f.arrayBuffer()), mediaType: f.type })));
    const data = await extractFromPages(pages);
    const trips = data.trips.map((t) => ({ ...t, countryCode: t.countryCode.toUpperCase() }));
    return { ok: true, profile: data.profile, trips, issues: [...data.issues, ...scanChecks(data.profile, trips)] };
  } catch (error) {
    console.error("Document reading (pages) failed:", error);
    const msg = error instanceof Error ? error.message : "";
    if (msg === "AI_KEY_INVALID") return { error: "The AI reader key on the server is not valid. The site owner needs to check ANTHROPIC_API_KEY in Vercel." };
    if (msg === "AI_BUSY") return { error: "The AI reader is busy right now. Please wait a minute and press Read again." };
    return { error: "Could not read this document. Try a clearer photo (flat, bright, whole page), or type the details below." };
  }
}

function cleanTrip(t: ImportTrip): { error: string } | { values: ImportTrip } {
  const countryCode = String(t.countryCode ?? "").toUpperCase();
  const dep = String(t.departureDate ?? "");
  const ret = t.returnDate ? String(t.returnDate) : null;
  if (!isCountryCode(countryCode)) return { error: `Unknown country code "${countryCode}".` };
  if (!isDate(dep)) return { error: `Invalid departure date for ${countryCode}.` };
  if (ret && (!isDate(ret) || ret < dep)) return { error: `Return date for ${countryCode} (${dep}) is invalid or before departure.` };
  const s = (v: unknown, max: number) => (v ? String(v).trim().slice(0, max) || null : null);
  return {
    values: {
      countryCode,
      city: s(t.city, 120),
      departureDate: dep,
      returnDate: ret,
      purpose: s(t.purpose, 200) ?? "",
      passportNumber: s(t.passportNumber, 30)?.toUpperCase() ?? null,
      notes: s(t.notes, 1000),
      stayedAt: s(t.stayedAt, 200),
      stayedAddress: s(t.stayedAddress, 300),
    },
  };
}

/** A visit's hotel rows, cleaned (name required; dates must be real dates). */
function cleanHotels(list: VisitHotel[] | undefined): VisitHotel[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const s = (v: unknown, max: number) => (v ? String(v).trim().slice(0, max) || null : null);
  const d = (v: unknown) => (typeof v === "string" && isDate(v) ? v : null);
  return list
    .slice(0, 30)
    .map((h) => ({ stayId: h.stayId && isUuid(h.stayId) ? h.stayId : null, name: s(h.name, 160) ?? "", address: s(h.address, 300), checkIn: d(h.checkIn), checkOut: d(h.checkOut) }))
    .filter((h) => h.name);
}

/**
 * Saves a visit's hotels as its stays: updates the ones already saved, adds new ones, and removes
 * stays taken out of the form (only those without a booking document, so no document is ever lost).
 */
async function syncVisitHotels(
  tx: Awaited<ReturnType<typeof getDb>>,
  profileId: string,
  tripId: string,
  trip: { countryCode: string; city: string | null },
  hotels: VisitHotel[],
) {
  const saved = await tx<{ id: string; hasFile: boolean }[]>`
    select id, data is not null as has_file from stays where profile_id = ${profileId} and trip_id = ${tripId}`;
  const ids = new Set(saved.map((x) => x.id));
  const kept = new Set<string>();
  for (const h of hotels) {
    const checkOut = h.checkIn && h.checkOut && h.checkOut < h.checkIn ? null : h.checkOut ?? null;
    const values = { name: h.name, address: h.address ?? null, checkIn: h.checkIn ?? null, checkOut };
    if (h.stayId && ids.has(h.stayId)) {
      kept.add(h.stayId);
      await tx`update stays set ${tx(values)}, updated_at = now() where id = ${h.stayId}`;
    } else {
      await tx`insert into stays ${tx({ ...values, profileId, tripId, kind: "Hotel", countryCode: trip.countryCode, city: trip.city })}`;
    }
  }
  const drop = saved.filter((x) => !kept.has(x.id) && !x.hasFile).map((x) => x.id);
  if (drop.length) await tx`delete from stays where id in ${tx(drop)}`;
}

function profileValuesFrom(p: ImportProfile) {
  const s = (v: unknown, max: number) => (v ? String(v).trim().slice(0, max) || null : null);
  const dob = s(p.dateOfBirth, 10);
  const email = s(p.email, 200);
  return {
    fullName: s(p.fullName, 160),
    dateOfBirth: dob && isDate(dob) ? dob : null,
    sex: s(p.sex, 20),
    nationality: s(p.nationality, 80),
    address: s(p.address, 400),
    phone: s(p.phone, 40),
    email: email && EMAIL_RE.test(email) ? email : null,
    passportNumber: s(p.passportNumber, 30)?.toUpperCase() ?? null,
    nationalId: s(p.nationalId, 40)?.toUpperCase() ?? null,
    email2: s(p.email2, 200),
    whatsapp: s(p.whatsapp, 40),
    phone2: s(p.phone2, 40),
    citizenship: s(p.citizenship, 80),
    otherCitizenship: s(p.otherCitizenship, 160),
    tin: s(p.tin, 40)?.toUpperCase() ?? null,
    passportIssueDate: p.passportIssueDate && isDate(p.passportIssueDate) ? p.passportIssueDate : null,
    passportExpiryDate: p.passportExpiryDate && isDate(p.passportExpiryDate) ? p.passportExpiryDate : null,
    previousPassports: (p.previousPassports ?? [])
      .map((x) => String(x).trim().toUpperCase().slice(0, 30))
      .filter(Boolean)
      .slice(0, MAX_PREVIOUS_PASSPORTS),
    photo:
      typeof p.photo === "string" && p.photo.startsWith("data:image/") && p.photo.length <= MAX_PHOTO_CHARS
        ? p.photo
        : null,
  };
}

/**
 * Update button: replaces the whole record with the edited form (card details + every visit).
 * Visits keep their id when edited; visits removed from the form are deleted. Users: own record only.
 */
export async function updateRecord(
  profileId: string,
  payload: { profile: ImportProfile; trips: ImportTrip[] },
  /** "card" saves only the travel card, "record" only the visits, "all" both. */
  part: "card" | "record" | "all" = "all",
): Promise<{ error: string } | { profileId: string; skipped?: number }> {
  if (!isUuid(profileId)) return { error: "Unknown record." };
  const session = await requireProfileAccess(profileId, "write");
  const values = profileValuesFrom(payload.profile);
  if (part !== "record" && !values.fullName) return { error: "Full name is required." };
  if (values.passportIssueDate && values.passportExpiryDate && values.passportExpiryDate <= values.passportIssueDate) {
    return { error: "Passport expiry date must be after the issue date." };
  }
  const trips: (ImportTrip & { id: string | null })[] = [];
  const seen = new Set<string>();
  let merged = 0;
  for (const trip of payload.trips.slice(0, 500)) {
    const cleaned = cleanTrip(trip);
    if ("error" in cleaned) return { error: cleaned.error };
    const key = `${cleaned.values.countryCode}|${cleaned.values.departureDate}|${cleaned.values.returnDate ?? ""}`;
    if (seen.has(key)) {
      merged++; // the same visit twice in the form: keep one
      continue;
    }
    seen.add(key);
    trips.push({ ...cleaned.values, id: trip.id && isUuid(trip.id) ? trip.id : null, hotels: cleanHotels(trip.hotels) });
  }

  const sql = await getDb();
  const [before] = await sql<{ fullName: string }[]>`select full_name from profiles where id = ${profileId}`;
  if (before) {
    const what = part === "card" ? "travel card" : part === "record" ? "immigration record" : "travel card and immigration record";
    await saveRestorePoint(sql, { profileRecord: profileId }, `Before saving the ${what} of ${before.fullName || "(no name)"}`, session.email);
  }
  await sql.begin(async (tx) => {
    if (part !== "record") {
      await tx`update profiles set ${tx({ ...values, fullName: values.fullName! })}, updated_at = now() where id = ${profileId}`;
    } else {
      await tx`update profiles set updated_at = now() where id = ${profileId}`;
    }
    if (part === "card") return;
    const rows = await tx<{ id: string; countryCode: string; departureDate: string; returnDate: string | null }[]>`
      select id, trim(country_code) as country_code, departure_date, return_date from trips where profile_id = ${profileId}`;
    const existing = new Set(rows.map((r) => r.id));
    // A row without an id that matches a saved visit (same country + dates) updates that visit instead of adding a copy.
    const byKey = new Map(rows.map((r) => [`${r.countryCode}|${r.departureDate}|${r.returnDate ?? ""}`, r.id]));
    const claimed = new Set(trips.map((t) => t.id).filter(Boolean));
    for (const t of trips) {
      if (t.id && existing.has(t.id)) continue;
      const match = byKey.get(`${t.countryCode}|${t.departureDate}|${t.returnDate ?? ""}`);
      if (match && !claimed.has(match)) {
        t.id = match;
        claimed.add(match);
      }
    }
    const keep = trips.filter((t) => t.id && existing.has(t.id)).map((t) => t.id!);
    if (keep.length) await tx`delete from trips where profile_id = ${profileId} and id not in ${tx(keep)}`;
    else await tx`delete from trips where profile_id = ${profileId}`;
    for (const { id, hotels, ...t } of trips) {
      let tripId = id;
      if (id && existing.has(id)) await tx`update trips set ${tx(t)} where id = ${id} and profile_id = ${profileId}`;
      else [{ id: tripId }] = await tx<{ id: string }[]>`insert into trips ${tx({ ...t, profileId })} returning id`;
      if (hotels && tripId) await syncVisitHotels(tx as never, profileId, tripId, t, hotels);
    }
  });
  await flash(
    part === "card" ? "Travel card saved successfully" : part === "record" ? `Immigration record saved successfully (${trips.length} visits)` : "Record saved successfully",
  );
  refresh();
  return { profileId, skipped: merged };
}

/** Saves reviewed data: creates a new profile (target "new") or fills an existing one, then adds the trips. */
export async function saveImport(
  target: string,
  payload: { profile: ImportProfile; trips: ImportTrip[] },
): Promise<{ error: string } | { profileId: string; added?: number; skipped?: number }> {
  const session = await requireAuth();
  if (session.role !== "admin" && (target === "new" || target !== session.profileId)) {
    return { error: "You can only import into your own record." };
  }
  if (session.role === "admin" && !hasPermission(session, "customers.write")) return { error: "You don't have permission to add customers." };
  if (target !== "new" && !(await canAccessProfile(session, target, "write"))) return { error: "Unknown record." };
  const trips = [];
  for (const trip of payload.trips.slice(0, 500)) {
    const cleaned = cleanTrip(trip);
    if ("error" in cleaned) return { error: cleaned.error };
    trips.push({ ...cleaned.values, hotels: cleanHotels(trip.hotels) });
  }
  const profileValues = profileValuesFrom(payload.profile);

  const sql = await getDb();
  let profileId = target;
  if (target === "new") {
    if (!profileValues.fullName) return { error: "Full name is required to create a new profile." };
    const limit = await checkLimit(session.organizationId, "customers");
    if (limit) return { error: limit };
    const [row] = await sql<{ id: string }[]>`insert into profiles ${sql({
      ...profileValues,
      fullName: profileValues.fullName,
      organizationId: session.organizationId,
    })} returning id`;
    profileId = row.id;
  } else {
    if (!isUuid(target)) return { error: "Unknown profile." };
    // Only fill fields that are empty in the existing profile; never overwrite.
    const [existing] = await sql<Record<string, unknown>[]>`select * from profiles where id = ${target}`;
    if (!existing) return { error: "Profile not found." };
    const updates: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(profileValues)) {
      const current = existing[key];
      const isEmpty = current == null || current === "" || (Array.isArray(current) && current.length === 0);
      const hasValue = value != null && value !== "" && !(Array.isArray(value) && value.length === 0);
      if (isEmpty && hasValue) updates[key] = value;
    }
    if (Object.keys(updates).length) {
      await sql`update profiles set ${sql(updates)}, updated_at = now() where id = ${target}`;
    }
  }
  // Skip visits that are already in the record (same country, departure and return date),
  // so importing the same document twice doesn't create duplicates.
  const existing = await sql<{ countryCode: string; departureDate: string; returnDate: string | null }[]>`
    select trim(country_code) as country_code, departure_date, return_date from trips where profile_id = ${profileId}`;
  const seen = new Set(existing.map((e) => `${e.countryCode}|${e.departureDate}|${e.returnDate ?? ""}`));
  const fresh = trips.filter((t) => {
    const key = `${t.countryCode}|${t.departureDate}|${t.returnDate ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const skipped = trips.length - fresh.length;
  if (trips.length && !fresh.length && target !== "new") {
    return { error: "This document is already added. All these visits are already in the record, so nothing was added again." };
  }
  if (fresh.length) {
    await sql.begin(async (tx) => {
      for (const { hotels, ...t } of fresh) {
        const [{ id }] = await tx<{ id: string }[]>`insert into trips ${tx({ ...t, profileId })} returning id`;
        if (hotels?.length) await syncVisitHotels(tx as never, profileId, id, t, hotels);
      }
    });
  }
  await flash(`Record saved successfully${fresh.length ? ` (${fresh.length} visit${fresh.length === 1 ? "" : "s"} added)` : ""}`);
  return { profileId, added: fresh.length, skipped };
}

export async function deleteTrip(tripId: string) {
  const session = await requireAdmin(); // deleting trips is admin-only
  if (!isUuid(tripId)) return;
  const sql = await getDb();
  const [owner] = await sql<{ profileId: string }[]>`select profile_id from trips where id = ${tripId}`;
  if (!owner || !(await canAccessProfile(session, owner.profileId, "write"))) return;
  await saveRestorePoint(sql, { tripIds: [tripId] }, "Deleted a visit from the immigration record", session.email);
  await audit(session, "trip.deleted", { type: "trip", id: tripId });
  const [row] = await sql<{ profileId: string }[]>`delete from trips where id = ${tripId} returning profile_id`;
  if (row) await sql`update profiles set updated_at = now() where id = ${row.profileId}`;
  await flash("Visit deleted successfully");
  refresh();
}
