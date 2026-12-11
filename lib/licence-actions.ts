"use server";

import { refresh } from "next/cache";
import { prisma } from "./prisma";
import { flash } from "./flash";
import { isUuid } from "./data";
import { hashPassword, validatePassword } from "./password";
import { audit } from "./audit";
import { slugFor, ORGANIZATION_KINDS } from "./tenancy";
import { requireOrgAdmin, requireSuperAdmin } from "./session";
import { activateLicence, createLicence, renewLicence, revokeDevice, setLicenceStatus, transferLicence } from "./licensing";

export type LicenceFormState = { error?: string; ok?: string; key?: string } | undefined;

const text = (form: FormData, key: string, max = 200) => {
  const v = String(form.get(key) ?? "").trim();
  return v ? v.slice(0, max) : null;
};
const posInt = (form: FormData, key: string) => {
  const v = text(form, key, 10);
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 1_000_000 ? n : NaN;
};
const failed = (error: unknown) => ({ error: error instanceof Error ? error.message : "Something went wrong." });

// ───────── super-admin (platform operator) ─────────

/** Creates a licence; the key is returned once and never stored in plain text. */
export async function createLicenceAction(_: LicenceFormState, form: FormData): Promise<LicenceFormState> {
  const session = await requireSuperAdmin();
  const planCode = text(form, "planCode", 40);
  const organizationId = text(form, "organizationId", 40);
  const months = posInt(form, "months");
  const maxUsers = posInt(form, "maxUsers");
  const maxCustomers = posInt(form, "maxCustomers");
  const maxDevices = posInt(form, "maxDevices");
  if (!planCode) return { error: "Choose a plan." };
  if ([months, maxUsers, maxCustomers, maxDevices].some((n) => Number.isNaN(n))) return { error: "Numbers must be whole numbers above 0." };
  if (organizationId && !isUuid(organizationId)) return { error: "Unknown organisation." };
  try {
    const { key } = await createLicence(session, { planCode, organizationId, months, maxUsers, maxCustomers, maxDevices, notes: text(form, "notes", 500) });
    refresh();
    return { ok: organizationId ? "Licence created and activated for the organisation." : "Licence created. Give this key to the customer:", key };
  } catch (error) {
    return failed(error);
  }
}

export async function renewLicenceAction(licenceId: string, _: LicenceFormState, form: FormData): Promise<LicenceFormState> {
  const session = await requireSuperAdmin();
  const months = posInt(form, "months");
  if (!isUuid(licenceId) || !months || Number.isNaN(months)) return { error: "Enter the number of months." };
  try {
    await renewLicence(session, licenceId, months);
    refresh();
    return { ok: `Renewed for ${months} month${months === 1 ? "" : "s"}.` };
  } catch (error) {
    return failed(error);
  }
}

export async function setLicenceStatusAction(licenceId: string, status: "active" | "suspended" | "cancelled", form: FormData) {
  const session = await requireSuperAdmin();
  if (!isUuid(licenceId)) return;
  try {
    await setLicenceStatus(session, licenceId, status, text(form, "reason", 300) ?? "");
    await flash(status === "active" ? "Licence resumed" : `Licence ${status}`);
  } catch (error) {
    await flash(failed(error).error, "error");
  }
  refresh();
}

export async function transferLicenceAction(licenceId: string, _: LicenceFormState, form: FormData): Promise<LicenceFormState> {
  const session = await requireSuperAdmin();
  const to = text(form, "organizationId", 40);
  if (!isUuid(licenceId) || !to || !isUuid(to)) return { error: "Choose the organisation." };
  try {
    await transferLicence(session, licenceId, to);
    refresh();
    return { ok: "Licence transferred. Its devices were released." };
  } catch (error) {
    return failed(error);
  }
}

export async function revokeDeviceAsSuperAdmin(activationId: string) {
  const session = await requireSuperAdmin();
  if (!isUuid(activationId)) return;
  await revokeDevice(session, activationId, null).catch(() => {});
  await flash("Device removed");
  refresh();
}

/** A new customer organisation with its owner account (business / enterprise sales). */
export async function createOrganizationAction(_: LicenceFormState, form: FormData): Promise<LicenceFormState> {
  const session = await requireSuperAdmin();
  const name = text(form, "name", 120);
  const kind = text(form, "kind", 20) ?? "business";
  const ownerName = text(form, "ownerName", 120) ?? "";
  const ownerEmail = String(form.get("ownerEmail") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!name) return { error: "Enter the organisation's name." };
  if (!(ORGANIZATION_KINDS as readonly string[]).includes(kind)) return { error: "Unknown edition." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) return { error: "Enter the owner's email." };
  const problem = validatePassword(password);
  if (problem) return { error: problem };
  const db = prisma();
  if (await db.admins.findUnique({ where: { email: ownerEmail } })) return { error: "An account with that email already exists." };
  const passwordHash = await hashPassword(password);
  const org = await db.organization.create({
    data: {
      name,
      slug: slugFor(name),
      kind,
      accounts: { create: { email: ownerEmail, name: ownerName, password_hash: passwordHash, role: "admin", org_role: "owner" } },
    },
  });
  await audit(session, "organization.created", { type: "organization", id: org.id, organizationId: org.id }, { kind });
  refresh();
  return { ok: `Organisation "${name}" created. The owner signs in with ${ownerEmail} and the password you set.` };
}

/** Suspending an organisation blocks its sign-ins; its data is kept untouched. */
export async function setOrganizationStatusAction(organizationId: string, status: "active" | "suspended") {
  const session = await requireSuperAdmin();
  if (!isUuid(organizationId) || organizationId === session.organizationId) return; // never lock yourself out
  await prisma().organization.update({ where: { id: organizationId }, data: { status } });
  await audit(session, `organization.${status === "active" ? "resumed" : "suspended"}`, { type: "organization", id: organizationId, organizationId });
  await flash(status === "active" ? "Organisation resumed" : "Organisation suspended (data kept)");
  refresh();
}

// ───────── organisation owners / admins ─────────

export async function activateLicenceAction(_: LicenceFormState, form: FormData): Promise<LicenceFormState> {
  const session = await requireOrgAdmin();
  const key = text(form, "key", 60);
  if (!key) return { error: "Enter the licence key." };
  const result = await activateLicence(session, key);
  if ("ok" in result) refresh();
  return result;
}

export async function revokeOwnDevice(activationId: string) {
  const session = await requireOrgAdmin();
  if (!isUuid(activationId)) return;
  await revokeDevice(session, activationId, session.organizationId).catch(() => {});
  await flash("Device removed");
  refresh();
}
