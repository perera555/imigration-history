import "server-only";
import { prisma } from "./prisma";
import { Prisma } from "./generated/prisma/client";
import { audit, type AuditActor } from "./audit";
import {
  decideEntitlement,
  generateLicenceKey,
  hashLicenceKey,
  keyHint,
  limitMessage,
  normalizeLicenceKey,
  type Entitlement,
  type LimitName,
} from "./licence-core";
import { createHash } from "node:crypto";

// Server-side licence management. Every check happens here, on the server: the browser is never trusted.

export type { Entitlement, LimitName } from "./licence-core";

async function freePlan() {
  const plan = await prisma().plan.findUnique({ where: { code: "free" } });
  if (!plan) throw new Error("The Free plan is missing (run the database migrations).");
  return plan;
}

/** What the organisation may do right now (plan, limits, features, read-only). */
export async function getEntitlement(organizationId: string): Promise<Entitlement> {
  const [licences, free] = await Promise.all([
    prisma().licence.findMany({ where: { organizationId }, include: { plan: true } }),
    freePlan(),
  ]);
  // Keep the stored status in step with the date (history shows when it expired).
  const now = new Date();
  for (const l of licences) {
    if (l.status === "active" && l.expiresAt && l.expiresAt <= now) {
      await prisma().licence.update({ where: { id: l.id }, data: { status: "expired" } });
      await prisma().licenceEvent.create({ data: { licenceId: l.id, type: "expired", actor: "system" } });
      l.status = "expired";
    }
  }
  return decideEntitlement(licences, free, now);
}

export async function hasFeature(organizationId: string, feature: string) {
  return (await getEntitlement(organizationId)).features.includes(feature);
}

/** How much of a limit is in use. */
export async function usage(organizationId: string, name: LimitName): Promise<number> {
  const db = prisma();
  switch (name) {
    case "customers":
      return db.profiles.count({ where: { organization_id: organizationId } });
    case "users":
      return db.admins.count({ where: { organization_id: organizationId } });
    case "branches":
      return db.branch.count({ where: { organizationId } });
    case "devices": {
      return db.licenceActivation.count({ where: { revokedAt: null, licence: { organizationId, status: "active" } } });
    }
    case "storageMb":
      return 0; // measured in the storage report (phase 15)
  }
}

/** Null when one more is allowed; otherwise the message to show the user. */
export async function checkLimit(organizationId: string, name: LimitName): Promise<string | null> {
  const entitlement = await getEntitlement(organizationId);
  if (!entitlement.readOnly && entitlement.limits[name] === null) return null;
  return limitMessage(entitlement, name, await usage(organizationId, name));
}

async function event(licenceId: string, type: string, actor: AuditActor | null, detail: Record<string, unknown> = {}) {
  await prisma().licenceEvent.create({ data: { licenceId, type, actor: actor?.email ?? "system", detail: detail as object } });
}

// ───────── super-admin operations ─────────

/** Creates a licence and returns its key — the only time the key is visible. */
export async function createLicence(
  actor: AuditActor,
  input: { planCode: string; organizationId?: string | null; months?: number | null; maxUsers?: number | null; maxCustomers?: number | null; maxDevices?: number | null; notes?: string | null },
) {
  const plan = await prisma().plan.findUnique({ where: { code: input.planCode } });
  if (!plan) throw new Error("Unknown plan.");
  const key = generateLicenceKey();
  const now = new Date();
  const assigned = !!input.organizationId;
  const licence = await prisma().licence.create({
    data: {
      keyHash: hashLicenceKey(key),
      keyHint: keyHint(key),
      planCode: plan.code,
      organizationId: input.organizationId ?? null,
      status: assigned ? "active" : "unused",
      startsAt: assigned ? now : null,
      activatedAt: assigned ? now : null,
      expiresAt: input.months ? addMonths(now, input.months) : null,
      maxUsers: input.maxUsers ?? null,
      maxCustomers: input.maxCustomers ?? null,
      maxDevices: input.maxDevices ?? null,
      notes: input.notes ?? null,
      createdBy: actor.email ?? null,
    },
  });
  await event(licence.id, "created", actor, { plan: plan.code, months: input.months ?? null, assigned });
  await audit(actor, "licence.created", { type: "licence", id: licence.id, organizationId: input.organizationId ?? null }, { plan: plan.code });
  return { licence, key };
}

/** A customer enters a key: it is attached to their organisation and starts now. */
export async function activateLicence(actor: AuditActor & { organizationId: string }, rawKey: string) {
  const key = normalizeLicenceKey(rawKey);
  if (!key) return { error: "That doesn't look like a licence key (IH-XXXXX-XXXXX-XXXXX-XXXXX)." };
  const licence = await prisma().licence.findUnique({ where: { keyHash: hashLicenceKey(key) } });
  // Same answer for unknown and already-used keys (no key probing).
  if (!licence || (licence.organizationId && licence.organizationId !== actor.organizationId)) {
    await audit(actor, "licence.activation_failed", { type: "licence" }, { hint: keyHint(key) });
    return { error: "This licence key is not valid or is already in use." };
  }
  if (licence.status === "suspended" || licence.status === "cancelled") return { error: `This licence is ${licence.status}. Contact support.` };
  if (licence.organizationId === actor.organizationId && licence.status === "active") return { ok: "This licence is already active." };
  const now = new Date();
  // The paid period starts at activation (a key bought earlier doesn't lose time).
  const months = licence.expiresAt && licence.createdAt ? monthsBetween(licence.createdAt, licence.expiresAt) : null;
  await prisma().licence.update({
    where: { id: licence.id },
    data: {
      organizationId: actor.organizationId,
      status: "active",
      startsAt: now,
      activatedAt: now,
      expiresAt: months ? addMonths(now, months) : licence.expiresAt,
    },
  });
  await event(licence.id, "activated", actor, { organizationId: actor.organizationId });
  await audit(actor, "licence.activated", { type: "licence", id: licence.id, organizationId: actor.organizationId });
  return { ok: "Licence activated." };
}

export async function renewLicence(actor: AuditActor, licenceId: string, months: number) {
  const l = await prisma().licence.findUnique({ where: { id: licenceId } });
  if (!l) throw new Error("Unknown licence.");
  // Renewal adds to the remaining time; an expired licence restarts from today.
  const from = l.expiresAt && l.expiresAt > new Date() ? l.expiresAt : new Date();
  const expiresAt = addMonths(from, months);
  await prisma().licence.update({ where: { id: licenceId }, data: { expiresAt, status: l.status === "expired" ? "active" : l.status } });
  await event(licenceId, "renewed", actor, { months, expiresAt: expiresAt.toISOString() });
  await audit(actor, "licence.renewed", { type: "licence", id: licenceId, organizationId: l.organizationId }, { months });
}

export async function setLicenceStatus(actor: AuditActor, licenceId: string, status: "active" | "suspended" | "cancelled", reason = "") {
  const l = await prisma().licence.findUnique({ where: { id: licenceId } });
  if (!l) throw new Error("Unknown licence.");
  if (l.status === "cancelled" && status !== "cancelled") throw new Error("A cancelled licence can't be reactivated; create a new one.");
  if (status === "active" && !l.organizationId) throw new Error("An unused licence is activated by entering its key.");
  await prisma().licence.update({ where: { id: licenceId }, data: { status, suspendedReason: status === "suspended" ? reason || null : null } });
  const type = status === "active" ? "resumed" : status;
  await event(licenceId, type, actor, reason ? { reason } : {});
  await audit(actor, `licence.${type}`, { type: "licence", id: licenceId, organizationId: l.organizationId }, reason ? { reason } : {});
}

/** Moves a licence to another organisation (its devices are released). */
export async function transferLicence(actor: AuditActor, licenceId: string, toOrganizationId: string) {
  const [l, org] = await Promise.all([
    prisma().licence.findUnique({ where: { id: licenceId } }),
    prisma().organization.findUnique({ where: { id: toOrganizationId } }),
  ]);
  if (!l) throw new Error("Unknown licence.");
  if (!org) throw new Error("Unknown organisation.");
  if (l.status === "cancelled") throw new Error("A cancelled licence can't be transferred.");
  await prisma().$transaction([
    prisma().licence.update({
      where: { id: licenceId },
      data: { organizationId: org.id, status: l.status === "unused" ? "active" : l.status, activatedAt: l.activatedAt ?? new Date(), startsAt: l.startsAt ?? new Date() },
    }),
    prisma().licenceActivation.updateMany({ where: { licenceId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  await event(licenceId, "transferred", actor, { from: l.organizationId, to: org.id });
  await audit(actor, "licence.transferred", { type: "licence", id: licenceId, organizationId: org.id }, { from: l.organizationId });
}

// ───────── devices ─────────

const deviceHash = (deviceId: string) => createHash("sha256").update(`device:${deviceId}`).digest("hex");

/**
 * Called when a signed-in browser / installed app checks its licence. Registers the device on the
 * organisation's licence if a slot is free. Returns whether this device may be used.
 */
export async function checkDevice(
  actor: AuditActor & { organizationId: string },
  input: { deviceId: string; deviceName?: string; platform?: string },
): Promise<{ allowed: boolean; message?: string; entitlement: Entitlement }> {
  const entitlement = await getEntitlement(actor.organizationId);
  if (!/^[A-Za-z0-9-]{16,64}$/.test(input.deviceId)) return { allowed: false, message: "Invalid device id.", entitlement };
  if (!entitlement.licenceId || entitlement.state !== "active") return { allowed: true, entitlement }; // Free / read-only: no device slots
  const hash = deviceHash(input.deviceId);
  const db = prisma();
  const existing = await db.licenceActivation.findUnique({ where: { licenceId_deviceHash: { licenceId: entitlement.licenceId, deviceHash: hash } } });
  if (existing && !existing.revokedAt) {
    await db.licenceActivation.update({ where: { id: existing.id }, data: { lastSeen: new Date(), accountId: actor.adminId ?? null } });
    return { allowed: true, entitlement };
  }
  const max = entitlement.limits.devices;
  const used = await db.licenceActivation.count({ where: { licenceId: entitlement.licenceId, revokedAt: null } });
  if (max !== null && used >= max) {
    return { allowed: false, message: `All ${max} devices of your licence are in use. Remove a device in Licence & devices to use this one.`, entitlement };
  }
  const data = {
    deviceName: (input.deviceName ?? "").slice(0, 80),
    platform: (input.platform ?? "").slice(0, 40),
    accountId: actor.adminId ?? null,
    lastSeen: new Date(),
    revokedAt: null,
  };
  if (existing) await db.licenceActivation.update({ where: { id: existing.id }, data });
  else {
    try {
      await db.licenceActivation.create({ data: { ...data, licenceId: entitlement.licenceId, deviceHash: hash } });
    } catch (error) {
      // Two checks from the same device at the same moment (e.g. two tabs opening): the other one
      // has just registered it, so this device is allowed and nothing more needs saving.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { allowed: true, entitlement };
      throw error;
    }
  }
  await event(entitlement.licenceId, "device_added", actor, { device: data.deviceName, platform: data.platform });
  return { allowed: true, entitlement };
}

/** Frees a device slot. Organisation admins: own licences only (checked by the caller passing organizationId). */
export async function revokeDevice(actor: AuditActor, activationId: string, organizationId: string | null) {
  const a = await prisma().licenceActivation.findUnique({ where: { id: activationId }, include: { licence: true } });
  if (!a || (organizationId && a.licence.organizationId !== organizationId)) throw new Error("Unknown device.");
  await prisma().licenceActivation.update({ where: { id: activationId }, data: { revokedAt: new Date() } });
  await event(a.licenceId, "device_removed", actor, { device: a.deviceName });
  await audit(actor, "licence.device_removed", { type: "licence", id: a.licenceId, organizationId: a.licence.organizationId });
}

// ───────── helpers ─────────

export function addMonths(date: Date, months: number) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

function monthsBetween(a: Date, b: Date) {
  return Math.max(1, Math.round((b.getTime() - a.getTime()) / (30.44 * 86_400_000)));
}
