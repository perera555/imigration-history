import "server-only";
import { prisma } from "./prisma";

export type Branding = { name: string; displayName: string; logoUrl: string | null; primaryColor: string | null };

/** The organisation's name and branding, for headers and pages. */
export async function getBranding(organizationId: string): Promise<Branding | null> {
  const org = await prisma().organization.findUnique({ where: { id: organizationId }, select: { name: true, branding: true } });
  if (!org) return null;
  const b = (org.branding ?? {}) as Record<string, unknown>;
  const logo = typeof b.logoUrl === "string" && b.logoUrl.startsWith("data:image/") ? b.logoUrl : null;
  const color = typeof b.primaryColor === "string" && /^#[0-9a-f]{6}$/i.test(b.primaryColor) ? b.primaryColor : null;
  return { name: org.name, displayName: (typeof b.displayName === "string" && b.displayName) || org.name, logoUrl: logo, primaryColor: color };
}
