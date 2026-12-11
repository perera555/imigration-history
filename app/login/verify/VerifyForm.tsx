"use client";

import { useActionState } from "react";
import Link from "next/link";
import { verifyTwoFactor } from "@/lib/actions";
import { SubmitButton } from "@/components/SubmitButton";

export function VerifyForm() {
  const [state, action] = useActionState(verifyTwoFactor, undefined);
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="field-label">Code</span>
        <input
          name="code"
          required
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={12}
          className="field text-center font-mono text-2xl tracking-[0.3em]"
          placeholder="123456"
        />
      </label>
      <SubmitButton className="btn btn-primary w-full" pendingText="Checking…">
        Sign in
      </SubmitButton>
      {state?.error && <p className="text-sm font-medium text-danger">{state.error}</p>}
      <p className="text-center text-sm">
        <Link href="/login" className="text-ink-soft hover:text-ink">
          ← Start again
        </Link>
      </p>
    </form>
  );
}
