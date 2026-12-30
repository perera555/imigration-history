"use client";

import { useActionState, useEffect, useRef } from "react";
import { addAdmin, setEmployeePermissions, type FormState } from "@/lib/actions";
import { PERMISSIONS } from "@/lib/tenancy";
import { SubmitButton } from "@/components/SubmitButton";
import { PasswordInput } from "@/components/PasswordInput";

export function AddAdminForm() {
  const [state, action] = useActionState(addAdmin, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);

  return (
    <form ref={ref} action={action} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <label>
          <span className="field-label">Account type</span>
          <select name="role" defaultValue="user" className="field">
            <option value="user">User / customer (own travel record)</option>
            <option value="employee">Employee (permissions you choose)</option>
            <option value="admin">Admin (manages everything)</option>
          </select>
        </label>
        <label>
          <span className="field-label">Full name</span>
          <input name="name" className="field" placeholder="Needed for a user" />
        </label>
        <label>
          <span className="field-label">Email *</span>
          <input type="email" name="email" required className="field" autoComplete="off" />
        </label>
        <label>
          <span className="field-label">Password *</span>
          <PasswordInput name="password" required minLength={8} className="" autoComplete="new-password" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Creating…">Create account</SubmitButton>
        {state?.error && <p className="text-sm font-medium text-danger">{state.error}</p>}
        {state?.ok && <p className="text-sm font-medium text-ok">✓ {state.ok}</p>}
      </div>
    </form>
  );
}

export function PasswordForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);

  return (
    <form ref={ref} action={formAction} className="flex flex-wrap items-center gap-3">
      <div className="w-full max-w-xs">
        <PasswordInput name="password" required minLength={8} placeholder="New password (min 8)" autoComplete="new-password" />
      </div>
      <SubmitButton className="btn btn-primary" pendingText="Saving…">
        Set password
      </SubmitButton>
      {state?.error && <p className="text-sm font-medium text-danger">{state.error}</p>}
      {state?.ok && <p className="text-sm font-medium text-ok">✓ {state.ok}</p>}
    </form>
  );
}

/** Tick what an employee may do. */
export function PermissionsForm({ accountId, current }: { accountId: string; current: string[] }) {
  const [state, action] = useActionState(setEmployeePermissions.bind(null, accountId), undefined);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {Object.entries(PERMISSIONS).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2">
            <input type="checkbox" name="permissions" value={key} defaultChecked={current.includes(key)} className="size-4 accent-[#c9a54c]" />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton className="btn btn-ghost" pendingText="Saving…">
          Save permissions
        </SubmitButton>
        {state?.error && <p className="text-sm font-medium text-danger">{state.error}</p>}
        {state?.ok && <p className="text-sm font-medium text-ok">✓ {state.ok}</p>}
      </div>
    </form>
  );
}
