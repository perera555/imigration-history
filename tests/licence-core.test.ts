// Unit tests for the licence rules (no database). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decideEntitlement,
  generateLicenceKey,
  hashLicenceKey,
  licenceIsValid,
  limitMessage,
  normalizeLicenceKey,
  type LicenceLike,
  type PlanLike,
} from "../lib/licence-core.ts";

const free: PlanLike = { code: "free", name: "Free", edition: "individual", sortOrder: 1, features: ["profiles"], limits: { users: 1, customers: 1, devices: 2, branches: 0, storageMb: 200 } };
const pro: PlanLike = { code: "personal_pro", name: "Personal Pro", edition: "individual", sortOrder: 2, features: ["profiles", "ai_scan"], limits: { users: 6, customers: 10, devices: 6, branches: 0, storageMb: 5000 } };
const ent: PlanLike = { code: "enterprise", name: "Enterprise", edition: "enterprise", sortOrder: 5, features: ["api"], limits: { users: null, customers: null, devices: null, branches: null, storageMb: null } };
const day = 86_400_000;
const now = new Date("2026-12-09T12:00:00Z");
const lic = (plan: PlanLike, over: Partial<LicenceLike> = {}): LicenceLike => ({
  id: crypto.randomUUID(), planCode: plan.code, status: "active", startsAt: new Date(now.getTime() - day), expiresAt: null,
  maxUsers: null, maxCustomers: null, maxDevices: null, plan, ...over,
});

test("keys: format, normalisation of what customers type, stable hash", () => {
  const key = generateLicenceKey();
  assert.match(key, /^IH-[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){3}$/);
  assert.equal(normalizeLicenceKey(key.toLowerCase().replace(/-/g, " ")), key);
  assert.equal(normalizeLicenceKey("not a key"), null);
  assert.equal(hashLicenceKey(key), hashLicenceKey(normalizeLicenceKey(key)!));
  assert.notEqual(generateLicenceKey(), generateLicenceKey());
});

test("no licence: Free plan, not read-only", () => {
  const e = decideEntitlement([], free, now);
  assert.equal(e.state, "free");
  assert.equal(e.planCode, "free");
  assert.equal(e.readOnly, false);
  assert.equal(limitMessage(e, "customers", 0), null);
  assert.match(limitMessage(e, "customers", 1)!, /allows 1 traveller records/);
});

test("the highest valid plan wins; overrides replace plan limits", () => {
  const e = decideEntitlement([lic(pro, { maxCustomers: 50 }), lic(ent, { status: "suspended" })], free, now);
  assert.equal(e.planCode, "personal_pro");
  assert.equal(e.limits.customers, 50);
  assert.equal(e.limits.users, 6);
  assert.ok(e.features.includes("ai_scan"));
});

test("unlimited enterprise limits", () => {
  const e = decideEntitlement([lic(ent)], free, now);
  assert.equal(limitMessage(e, "customers", 1_000_000), null);
});

test("expired / suspended / cancelled: read-only, data kept (Free features), never blocked from viewing", () => {
  for (const [status, expected] of [["active", "expired"], ["suspended", "suspended"], ["cancelled", "cancelled"]] as const) {
    const e = decideEntitlement([lic(pro, { status, expiresAt: status === "active" ? new Date(now.getTime() - day) : null })], free, now);
    assert.equal(e.state, expected, status);
    assert.equal(e.readOnly, true);
    assert.match(limitMessage(e, "customers", 0)!, /kept/);
  }
});

test("validity window", () => {
  assert.equal(licenceIsValid({ status: "active", startsAt: null, expiresAt: null }, now), true);
  assert.equal(licenceIsValid({ status: "active", startsAt: new Date(now.getTime() + day), expiresAt: null }, now), false);
  assert.equal(licenceIsValid({ status: "active", startsAt: null, expiresAt: now }, now), false);
  assert.equal(licenceIsValid({ status: "unused", startsAt: null, expiresAt: null }, now), false);
});
