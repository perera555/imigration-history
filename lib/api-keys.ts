import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "./prisma";
import { hasFeature } from "./licensing";

export const API_SCOPES = ["customers.read", "reports.read"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** A new random key, e.g. ihk_3f…; only its hash is stored, so it is shown once. */
export function newApiKey() {
  const key = `ihk_${randomBytes(24).toString("base64url")}`;
  return { key, hash: hashKey(key), hint: key.slice(-4) };
}

export type ApiCaller = { organizationId: string; keyId: string; scopes: string[] };

/**
 * Checks "Authorization: Bearer ihk_…". Returns the caller, or a Response to send back
 * (401 bad key, 403 missing scope or plan without the API feature).
 */
export async function authenticateApi(request: Request, scope: ApiScope): Promise<ApiCaller | Response> {
  const header = request.headers.get("authorization") ?? "";
  const key = header.match(/^Bearer\s+(ihk_[A-Za-z0-9_-]{20,80})$/)?.[1];
  if (!key) return Response.json({ error: "Missing or malformed API key." }, { status: 401 });
  const row = await prisma().apiKey.findUnique({ where: { keyHash: hashKey(key) } });
  if (!row || row.revokedAt) return Response.json({ error: "Invalid API key." }, { status: 401 });
  if (!(await hasFeature(row.organizationId, "api"))) return Response.json({ error: "Your plan does not include API access." }, { status: 403 });
  if (!row.scopes.includes(scope)) return Response.json({ error: `This key lacks the "${scope}" scope.` }, { status: 403 });
  await prisma().apiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } });
  return { organizationId: row.organizationId, keyId: row.id, scopes: row.scopes };
}
