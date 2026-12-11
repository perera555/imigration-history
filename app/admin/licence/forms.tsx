"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { activateLicenceAction } from "@/lib/licence-actions";

export function ActivateLicenceForm() {
  const [state, action] = useActionState(activateLicenceAction, undefined);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="min-w-64 flex-1">
        <span className="field-label">Licence key</span>
        <input name="key" required className="field font-mono uppercase" placeholder="IH-XXXXX-XXXXX-XXXXX-XXXXX" autoComplete="off" spellCheck={false} />
      </label>
      <SubmitButton pendingText="Checking…">Activate</SubmitButton>
      {state?.error && <p className="w-full text-sm font-medium text-danger">{state.error}</p>}
      {state?.ok && <p className="w-full text-sm font-medium text-ok">✓ {state.ok}</p>}
    </form>
  );
}
