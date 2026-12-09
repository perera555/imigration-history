// Pure licence logic (no database): key format, hashing, and how limits / features are decided.
// Kept free of server-only imports so it can be unit-tested directly (tests/licence-core.test.ts).
import { createHash, randomBytes } from "node:crypto";

/** Crockford base32 (no I, L, O, U): easy to read aloud and type. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A new licence key: "IH-XXXXX-XXXXX-XXXXX-XXXXX" (100 random bits). Shown once; only its hash is stored. */
export function generateLicenceKey(): string {
  const bytes = randomBytes(20);
  const chars = Array.from(bytes, (b) => ALPHABET[b % 32]).join("");
  return `IH-${chars.slice(0, 5)}-${chars.slice(5, 10)}-${chars.slice(10, 15)}-${chars.slice(15, 20)}`;
}

/** Same key whatever the case, spaces or look-alike letters the customer typed. */
export function normalizeLicenceKey(input: string): string | null {
  const s = input
    .toUpperCase()
    .replace(/[\s_]/g, "")
    .replace(/^IH-?/, "") // the prefix first, before look-alike letters are swapped
    .replace(/-/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (!/^[0-9A-HJKMNP-TV-Z]{20}$/.test(s)) return null;
  return `IH-${s.slice(0, 5)}-${s.slice(5, 10)}-${s.slice(10, 15)}-${s.slice(15, 20)}`;
}

export function hashLicenceKey(key: string): string {
  return createHash("sha256").update(`immigration-history-licence:${key}`).digest("hex");
}

export const keyHint = (key: string) => key.slice(-5);

export type Limits = { users: number | null; customers: number | null; devices: number | null; branches: number | null; storageMb: number | null };
export type LimitName = keyof Limits;

export type PlanLike = { code: string; name: string; edition: string; limits: unknown; features: string[]; sortOrder: number };
export type LicenceLike = {
  id: string;
  planCode: string;
  status: string;
  startsAt: Date | null;
  expiresAt: Date | null;
  maxUsers: number | null;
  maxCustomers: number | null;
  maxDevices: number | null;
  plan: PlanLike;
};

export type Entitlement = {
  licenceId: string | null;
  planCode: string;
  planName: string;
  edition: string;
  /** active = a valid licence; free = no licence; expired / suspended / cancelled = the licence that applied. */
  state: "active" | "free" | "expired" | "suspended" | "cancelled";
  expiresAt: Date | null;
  limits: Limits;
  features: string[];
  /** Expired / suspended / cancelled: data stays readable, but nothing new can be added. Never deleted. */
  readOnly: boolean;
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function planLimits(plan: PlanLike): Limits {
  const l = (plan.limits ?? {}) as Record<string, unknown>;
  return { users: num(l.users), customers: num(l.customers), devices: num(l.devices), branches: num(l.branches), storageMb: num(l.storageMb) };
}

/** True when the licence is usable right now. */
export function licenceIsValid(l: Pick<LicenceLike, "status" | "startsAt" | "expiresAt">, now = new Date()) {
  if (l.status !== "active") return false;
  if (l.startsAt && l.startsAt > now) return false;
  return !l.expiresAt || l.expiresAt > now;
}

/**
 * What an organisation may do: the best valid licence (highest plan); with none, the Free plan.
 * A licence that has lapsed (expired, suspended, cancelled) and no other valid one = read-only Free:
 * customer data is never deleted or hidden when a subscription ends.
 */
export function decideEntitlement(licences: LicenceLike[], freePlan: PlanLike, now = new Date()): Entitlement {
  const valid = licences.filter((l) => licenceIsValid(l, now)).sort((a, b) => b.plan.sortOrder - a.plan.sortOrder);
  const best = valid[0];
  if (best) {
    const base = planLimits(best.plan);
    return {
      licenceId: best.id,
      planCode: best.plan.code,
      planName: best.plan.name,
      edition: best.plan.edition,
      state: "active",
      expiresAt: best.expiresAt,
      limits: {
        ...base,
        users: best.maxUsers ?? base.users,
        customers: best.maxCustomers ?? base.customers,
        devices: best.maxDevices ?? base.devices,
      },
      features: best.plan.features,
      readOnly: false,
    };
  }
  // The most recent licence that stopped applying, if any, decides the read-only state.
  const lapsed = licences
    .filter((l) => l.status !== "unused")
    .sort((a, b) => (b.expiresAt?.getTime() ?? 0) - (a.expiresAt?.getTime() ?? 0))[0];
  const state: Entitlement["state"] = !lapsed
    ? "free"
    : lapsed.status === "suspended"
      ? "suspended"
      : lapsed.status === "cancelled"
        ? "cancelled"
        : "expired";
  return {
    licenceId: lapsed?.id ?? null,
    planCode: freePlan.code,
    planName: freePlan.name,
    edition: freePlan.edition,
    state,
    expiresAt: lapsed?.expiresAt ?? null,
    limits: planLimits(freePlan),
    features: freePlan.features,
    readOnly: state !== "free",
  };
}

export const LIMIT_LABEL: Record<LimitName, string> = {
  users: "accounts",
  customers: "traveller records",
  devices: "devices",
  branches: "branches",
  storageMb: "MB of storage",
};

/** Null when one more is allowed; otherwise the message to show. */
export function limitMessage(e: Entitlement, name: LimitName, used: number): string | null {
  if (e.readOnly) {
    return `Your ${e.planName === "Free" ? "" : `${e.planName} `}licence is ${e.state}. Your records are kept and can be viewed; renew the licence to add new ones.`;
  }
  const max = e.limits[name];
  if (max === null || used < max) return null;
  return `Your ${e.planName} plan allows ${max} ${LIMIT_LABEL[name]}. Upgrade the plan to add more.`;
}
