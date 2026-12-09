import "server-only";
import { headers } from "next/headers";
import { prisma } from "./prisma";
import type { Prisma } from "./generated/prisma/client";

export type AuditActor = { adminId?: string | null; email?: string | null; organizationId?: string | null };

/**
 * Records who did what. Never throws: a failed audit write must not break the action itself
 * (it is logged to the server console instead). Never pass secrets or document contents in `detail`.
 */
export async function audit(
  actor: AuditActor | null,
  action: string,
  target?: { type: string; id?: string | null; organizationId?: string | null },
  detail: Prisma.InputJsonValue = {},
) {
  try {
    let ip: string | null = null;
    let userAgent: string | null = null;
    try {
      const h = await headers();
      ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip");
      userAgent = h.get("user-agent")?.slice(0, 300) ?? null;
    } catch {
      /* outside a request (scripts, cron) */
    }
    await prisma().auditLog.create({
      data: {
        organizationId: target?.organizationId ?? actor?.organizationId ?? null,
        actorId: actor?.adminId ?? null,
        actorEmail: actor?.email ?? "",
        action,
        targetType: target?.type ?? null,
        targetId: target?.id ?? null,
        ip,
        userAgent,
        detail,
      },
    });
  } catch (error) {
    console.error("Audit log write failed:", action, error);
  }
}
