"use server";
import { refresh } from "next/cache";

import { getDb } from "./db";
import { audit } from "./audit";
import { createSession, requireAuth } from "./session";
import { verifyPassword } from "./password";
import { seal, open as openSecret } from "./secret-box";
import { hashBackupCode, newBackupCodes, newTotpSecret, otpauthUrl, verifyTotp } from "./totp";

export type SecurityState = { error?: string; ok?: string; codes?: string[]; qr?: string; secret?: string } | undefined;

async function passwordOk(adminId: string, password: string) {
  const sql = await getDb();
  const [row] = await sql<{ passwordHash: string }[]>`select password_hash from admins where id = ${adminId}`;
  return !!row && (await verifyPassword(password, row.passwordHash));
}

/** Step 1: a new secret (stored encrypted, not active yet) and its QR code for the authenticator app. */
export async function startTwoFactor(): Promise<SecurityState> {
  const session = await requireAuth();
  const sql = await getDb();
  const [row] = await sql<{ totpEnabled: boolean }[]>`select totp_enabled from admins where id = ${session.adminId}`;
  if (row?.totpEnabled) return { error: "Two-step sign-in is already on." };
  const secret = newTotpSecret();
  await sql`update admins set totp_secret = ${seal(secret)} where id = ${session.adminId}`;
  const QRCode = (await import("qrcode")).default;
  const qr = await QRCode.toString(otpauthUrl(secret, session.email), { type: "svg", margin: 1, width: 200 });
  return { qr, secret };
}

/** Step 2: the first code from the app turns it on and gives the backup codes (shown once). */
export async function confirmTwoFactor(_: SecurityState, form: FormData): Promise<SecurityState> {
  const session = await requireAuth();
  const sql = await getDb();
  const [row] = await sql<{ totpSecret: string | null; totpEnabled: boolean }[]>`select totp_secret, totp_enabled from admins where id = ${session.adminId}`;
  const secret = row?.totpSecret ? openSecret(row.totpSecret) : null;
  if (!secret || row?.totpEnabled) return { error: "Start the set-up again." };
  if (!verifyTotp(secret, String(form.get("code") ?? ""))) return { error: "That code is not right. Type the 6-digit code the app shows now." };
  const codes = newBackupCodes();
  await sql`update admins set totp_enabled = true, totp_backup_codes = ${codes.map(hashBackupCode)} where id = ${session.adminId}`;
  await audit(session, "2fa.enabled");
  // No page refresh here: the backup codes must stay on screen until they are saved.
  return { ok: "Two-step sign-in is on. Save these backup codes now; they won't be shown again.", codes };
}

export async function disableTwoFactor(_: SecurityState, form: FormData): Promise<SecurityState> {
  const session = await requireAuth();
  if (!(await passwordOk(session.adminId, String(form.get("password") ?? "")))) return { error: "Password is incorrect." };
  const sql = await getDb();
  await sql`update admins set totp_enabled = false, totp_secret = null, totp_backup_codes = '{}' where id = ${session.adminId}`;
  await audit(session, "2fa.disabled");
  refresh();
  return { ok: "Two-step sign-in is off." };
}

export async function newBackupCodesAction(_: SecurityState, form: FormData): Promise<SecurityState> {
  const session = await requireAuth();
  if (!(await passwordOk(session.adminId, String(form.get("password") ?? "")))) return { error: "Password is incorrect." };
  const codes = newBackupCodes();
  const sql = await getDb();
  const rows = await sql`update admins set totp_backup_codes = ${codes.map(hashBackupCode)} where id = ${session.adminId} and totp_enabled returning id`;
  if (!rows.length) return { error: "Turn on two-step sign-in first." };
  await audit(session, "2fa.backup_codes_renewed");
  return { ok: "New backup codes (the old ones no longer work):", codes };
}

/** Ends every session of this account on every device, except this one. */
export async function signOutEverywhere(): Promise<SecurityState> {
  const session = await requireAuth();
  const sql = await getDb();
  await sql`update admins set session_version = session_version + 1 where id = ${session.adminId}`;
  await createSession({ adminId: session.adminId, email: session.email }, true);
  await audit(session, "sessions.ended_everywhere");
  return { ok: "Signed out on every other device." };
}
