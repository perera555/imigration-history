"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "./prisma";
import { audit } from "./audit";
import { hasFeature } from "./licensing";
import { hasPermission, requireAdmin } from "./session";
import { isUuid } from "./data";
import { API_SCOPES, newApiKey } from "./api-keys";

export type ApiKeyState = { error?: string; key?: string } | undefined;

async function manager() {
  const session = await requireAdmin();
  if (!hasPermission(session, "settings.manage")) redirect("/admin");
  return session;
}

/** Creates an API key; the full key is returned once and never stored. */
export async function createApiKeyAction(_: ApiKeyState, form: FormData): Promise<ApiKeyState> {
  const session = await manager();
  if (!(await hasFeature(session.organizationId, "api"))) return { error: "API access is part of the Enterprise plan." };
  const name = String(form.get("name") ?? "").trim().slice(0, 80);
  if (!name) return { error: "Give the key a name, e.g. the system that will use it." };
  const scopes = API_SCOPES.filter((s) => form.get(s) === "on");
  if (!scopes.length) return { error: "Choose at least one permission." };
  const { key, hash, hint } = newApiKey();
  const row = await prisma().apiKey.create({
    data: { organizationId: session.organizationId, name, keyHash: hash, keyHint: hint, scopes, createdBy: session.adminId },
  });
  await audit(session, "api_key.created", { type: "api_key", id: row.id }, { name, scopes });
  refresh();
  return { key };
}

/** Revokes a key at once; requests using it get 401. */
export async function revokeApiKey(keyId: string) {
  const session = await manager();
  if (!isUuid(keyId)) return;
  const { count } = await prisma().apiKey.updateMany({
    where: { id: keyId, organizationId: session.organizationId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (count) await audit(session, "api_key.revoked", { type: "api_key", id: keyId });
  refresh();
}
