"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { createApiKeyAction } from "@/lib/api-key-actions";

export function CreateApiKeyForm() {
  const [state, action] = useActionState(createApiKeyAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="field-label">Key name</span>
        <input name="name" required maxLength={80} className="field" placeholder="e.g. CRM sync" />
      </label>
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="field-label">Permissions</legend>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="customers.read" defaultChecked className="size-4" /> Read travellers
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="reports.read" className="size-4" /> Read reports
        </label>
      </fieldset>
      <SubmitButton pendingText="Creating…">Create key</SubmitButton>
      {state?.error && <p className="text-sm font-medium text-danger">{state.error}</p>}
      {state?.key && (
        <div className="rounded-lg border border-ok bg-paper-2 p-4 text-sm">
          <p className="font-medium">Copy this key now — it will not be shown again:</p>
          <code className="mt-2 block select-all break-all font-mono" data-new-key>
            {state.key}
          </code>
        </div>
      )}
    </form>
  );
}
