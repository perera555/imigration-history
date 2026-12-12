"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { verifyBackupFile } from "@/lib/org-actions";

export function VerifyBackupForm() {
  const [state, action] = useActionState(verifyBackupFile, undefined);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3" data-verify-form>
      <input type="file" name="file" accept=".gz,.jsonl,application/gzip" className="text-sm" />
      <SubmitButton pendingText="Checking…" className="btn btn-ghost">
        Check a backup file
      </SubmitButton>
      {state?.error && <p className="w-full text-sm font-medium text-danger">{state.error}</p>}
      {state?.ok && <p className="w-full text-sm font-medium text-ok">✓ {state.ok}</p>}
    </form>
  );
}
