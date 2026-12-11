"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "./prisma";
import { audit } from "./audit";
import { checkLimit, getEntitlement } from "./licensing";
import { hasPermission, requireAdmin } from "./session";
import { isUuid } from "./data";

export type BranchState = { error?: string; ok?: string } | undefined;

async function manager() {
  const session = await requireAdmin();
  if (!hasPermission(session, "settings.manage")) redirect("/admin");
  return session;
}

/** Adds a branch (office) to the organisation, within the plan's branch limit. */
export async function createBranch(_: BranchState, form: FormData): Promise<BranchState> {
  const session = await manager();
  const name = String(form.get("name") ?? "").trim().slice(0, 80);
  if (!name) return { error: "Enter the branch name." };
  const e = await getEntitlement(session.organizationId);
  // Branch limits per plan decide (Business Starter 1, Professional 3, Enterprise unlimited); 0 = not offered.
  if (!e.features.includes("branches") && e.limits.branches === 0) return { error: "Branches are part of the Business and Enterprise plans." };
  const limit = await checkLimit(session.organizationId, "branches");
  if (limit) return { error: limit };
  const exists = await prisma().branch.findFirst({ where: { organizationId: session.organizationId, name } });
  if (exists) return { error: "There is already a branch with that name." };
  const branch = await prisma().branch.create({ data: { organizationId: session.organizationId, name } });
  await audit(session, "branch.created", { type: "branch", id: branch.id }, { name });
  refresh();
  return { ok: `Branch “${name}” added.` };
}

/** Removes a branch. Its staff and customers stay, just without a branch. */
export async function deleteBranch(branchId: string) {
  const session = await manager();
  if (!isUuid(branchId)) return;
  const { count } = await prisma().branch.deleteMany({ where: { id: branchId, organizationId: session.organizationId } });
  if (count) await audit(session, "branch.deleted", { type: "branch", id: branchId });
  refresh();
}

/** Puts a staff account in a branch (or none). Both must belong to the caller's organisation. */
export async function assignAccountBranch(accountId: string, form: FormData) {
  const session = await manager();
  const branchId = String(form.get("branchId") ?? "");
  if (!isUuid(accountId)) return;
  if (branchId && !(isUuid(branchId) && (await prisma().branch.findFirst({ where: { id: branchId, organizationId: session.organizationId } })))) return;
  await prisma().admins.updateMany({ where: { id: accountId, organization_id: session.organizationId }, data: { branch_id: branchId || null } });
  await audit(session, "branch.account_assigned", { type: "account", id: accountId }, { branchId: branchId || null });
  refresh();
}

/** Puts a traveller record in a branch (or none). Needs "customers.write"; both must be in the caller's organisation. */
export async function assignProfileBranch(profileId: string, form: FormData) {
  const session = await requireAdmin();
  if (!hasPermission(session, "customers.write") || !isUuid(profileId)) return;
  const branchId = String(form.get("branchId") ?? "");
  if (branchId && !(isUuid(branchId) && (await prisma().branch.findFirst({ where: { id: branchId, organizationId: session.organizationId } })))) return;
  const { count } = await prisma().profiles.updateMany({ where: { id: profileId, organization_id: session.organizationId }, data: { branch_id: branchId || null } });
  if (count) await audit(session, "branch.customer_assigned", { type: "profile", id: profileId }, { branchId: branchId || null });
  refresh();
}
