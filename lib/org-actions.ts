"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "./prisma";
import { audit } from "./audit";
import { hasPermission, requireAdmin } from "./session";

export type OrgState = { error?: string; ok?: string } | undefined;

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const MAX_LOGO = 200 * 1024;

/** Organisation name and branding (logo, colour, display name). Needs "settings.manage". */
export async function saveOrganizationSettings(_: OrgState, form: FormData): Promise<OrgState> {
  const session = await requireAdmin();
  if (!hasPermission(session, "settings.manage")) redirect("/admin");
  const name = String(form.get("name") ?? "").trim().slice(0, 120);
  const displayName = String(form.get("displayName") ?? "").trim().slice(0, 60);
  const color = String(form.get("primaryColor") ?? "").trim();
  if (!name) return { error: "Enter the organisation's name." };
  if (color && !/^#[0-9a-f]{6}$/i.test(color)) return { error: "Colour must look like #0b1f3a." };

  const org = await prisma().organization.findUnique({ where: { id: session.organizationId } });
  if (!org) return { error: "Organisation not found." };
  const branding: Record<string, unknown> = { ...((org.branding ?? {}) as Record<string, unknown>), displayName: displayName || null, primaryColor: color || null };

  const logo = form.get("logo");
  if (logo instanceof File && logo.size > 0) {
    if (!LOGO_TYPES.includes(logo.type)) return { error: "Logo must be a PNG, JPG, WEBP or SVG image." };
    if (logo.size > MAX_LOGO) return { error: "Logo is too large (max 200 KB)." };
    const bytes = Buffer.from(await logo.arrayBuffer());
    // SVG can carry scripts: only accept SVGs without script / event handlers / external references.
    if (logo.type === "image/svg+xml" && /<script|on\w+\s*=|javascript:|<foreignObject|xlink:href\s*=\s*["']?(?!#)/i.test(bytes.toString("utf8"))) {
      return { error: "That SVG contains scripts or links. Use a PNG instead." };
    }
    branding.logoUrl = `data:${logo.type};base64,${bytes.toString("base64")}`;
  }
  if (form.get("removeLogo") === "on") branding.logoUrl = null;

  await prisma().organization.update({ where: { id: org.id }, data: { name, branding: branding as object } });
  await audit(session, "organization.settings_changed", { type: "organization", id: org.id });
  refresh();
  return { ok: "Settings saved." };
}
