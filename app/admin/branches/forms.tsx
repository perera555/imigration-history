"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { assignAccountBranch, assignProfileBranch, createBranch } from "@/lib/branch-actions";

export function AddBranchForm() {
  const [state, action] = useActionState(createBranch, undefined);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="min-w-60 flex-1">
        <span className="field-label">New branch</span>
        <input name="name" required maxLength={80} className="field" placeholder="e.g. Colombo office" />
      </label>
      <SubmitButton pendingText="Adding…">Add branch</SubmitButton>
      {state?.error && <p className="w-full text-sm font-medium text-danger">{state.error}</p>}
      {state?.ok && <p className="w-full text-sm font-medium text-ok">✓ {state.ok}</p>}
    </form>
  );
}

export function AccountBranchSelect({ accountId, ...rest }: { accountId: string; branchId: string | null; branches: { id: string; name: string }[] }) {
  return <BranchSelect action={assignAccountBranch.bind(null, accountId)} {...rest} />;
}

export function ProfileBranchSelect({ profileId, ...rest }: { profileId: string; branchId: string | null; branches: { id: string; name: string }[] }) {
  return <BranchSelect action={assignProfileBranch.bind(null, profileId)} {...rest} />;
}

function BranchSelect({ action, branchId, branches }: { action: (form: FormData) => Promise<void>; branchId: string | null; branches: { id: string; name: string }[] }) {
  return (
    <form action={action} className="flex items-center gap-2">
      <select name="branchId" defaultValue={branchId ?? ""} className="field py-1.5" aria-label="Branch" onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        <option value="">No branch</option>
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
    </form>
  );
}
