import "server-only";
import { prisma } from "./prisma";
import { DEFAULT_ORGANIZATION_ID } from "./tenancy";

export type Branding = { name: string; displayName: string; logoUrl: string | null; primaryColor: string | null; locale: "en" | "si" };

/** The organisation's name and branding, for headers and pages. */
export async function getBranding(organizationId: string): Promise<Branding | null> {
  const org = await prisma().organization.findUnique({ where: { id: organizationId }, select: { name: true, branding: true, settings: true } });
  if (!org) return null;
  const b = (org.branding ?? {}) as Record<string, unknown>;
  const logo = typeof b.logoUrl === "string" && b.logoUrl.startsWith("data:image/") ? b.logoUrl : null;
  const color = typeof b.primaryColor === "string" && /^#[0-9a-f]{6}$/i.test(b.primaryColor) ? b.primaryColor : null;
  return { name: org.name, displayName: (typeof b.displayName === "string" && b.displayName) || org.name, logoUrl: logo, primaryColor: color, locale: (org.settings as Record<string, unknown> | null)?.locale === "si" ? "si" : "en" };
}

export type PdfBrand = { name: string; logo: string | null; color: string | null };

/**
 * Branding for documents about a profile, from the profile's organisation. Only PNG/JPEG logos (the PDF
 * renderer can't draw SVG/WEBP). The built-in family organisation without a logo keeps the plain look.
 */
export async function pdfBrandForProfile(profileId: string): Promise<PdfBrand | null> {
  const row = await prisma().profiles.findUnique({ where: { id: profileId }, select: { organization_id: true } });
  if (!row?.organization_id) return null;
  const b = await getBranding(row.organization_id);
  if (!b) return null;
  const logo = b.logoUrl && /^data:image\/(png|jpeg);base64,/.test(b.logoUrl) ? b.logoUrl : null;
  if (row.organization_id === DEFAULT_ORGANIZATION_ID && !logo && b.displayName === b.name) return null;
  return { name: b.displayName, logo, color: b.primaryColor };
}
