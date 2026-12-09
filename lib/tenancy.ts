/** The original installation's organisation (the family). Existing data was moved into it by migration 1. */
export const DEFAULT_ORGANIZATION_ID = "00000000-0000-4000-8000-000000000001";

export const ORGANIZATION_KINDS = ["individual", "business", "enterprise"] as const;
export type OrganizationKind = (typeof ORGANIZATION_KINDS)[number];

/** Every permission an employee can be given (owners and admins have all of them). */
export const PERMISSIONS = {
  "customers.read": "See customers and their records",
  "customers.write": "Add and update customers and their records",
  "documents.read": "Open customer documents and PDFs",
  "documents.write": "Upload customer documents",
  "reports.read": "See business reports",
  "billing.manage": "Manage subscription and invoices",
  "settings.manage": "Change organisation settings and branding",
} as const;
export type Permission = keyof typeof PERMISSIONS;

/** URL-safe slug from a name, with a random suffix so it is unique. */
export function slugFor(name: string) {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${base || "org"}-${crypto.randomUUID().slice(0, 6)}`;
}
