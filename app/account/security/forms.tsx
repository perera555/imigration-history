"use client";

import { useActionState, useState, useTransition } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { PasswordInput } from "@/components/PasswordInput";
import {
  confirmTwoFactor,
  disableTwoFactor,
  newBackupCodesAction,
  signOutEverywhere,
  startTwoFactor,
  type SecurityState,
} from "@/lib/security-actions";

function Codes({ codes }: { codes: string[] }) {
  return (
    <div className="rounded-2xl border-2 border-gold bg-gold/10 p-4">
      <p className="text-sm font-semibold text-navy">Backup codes — save them now (each works once):</p>
      <ul className="mt-2 grid grid-cols-2 gap-1 font-mono text-sm sm:grid-cols-5">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <button type="button" className="btn btn-ghost mt-3 py-1! text-xs" onClick={() => navigator.clipboard.writeText(codes.join("\n")).catch(() => {})}>
        Copy all
      </button>
    </div>
  );
}

const Msg = ({ s }: { s: SecurityState }) => (
  <>
    {s?.error && <p className="text-sm font-medium text-danger">{s.error}</p>}
    {s?.ok && <p className="text-sm font-medium text-ok">✓ {s.ok}</p>}
  </>
);

export function EnableTwoFactor() {
  const [setup, setSetup] = useState<SecurityState>(undefined);
  const [pending, start] = useTransition();
  const [state, action] = useActionState(confirmTwoFactor, undefined);
  if (state?.codes) {
    return (
      <div className="space-y-3">
        <Msg s={state} />
        <Codes codes={state.codes} />
      </div>
    );
  }
  if (!setup?.qr) {
    return (
      <div className="space-y-2">
        <button type="button" className="btn btn-primary" disabled={pending} onClick={() => start(async () => setSetup(await startTwoFactor()))}>
          {pending ? "Preparing…" : "Turn on two-step sign-in"}
        </button>
        <Msg s={setup} />
      </div>
    );
  }
  return (
    <div className="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-start">
      {/* QR code made on our server from the new secret (SVG). */}
      <div className="w-[200px] rounded-xl bg-white p-2" dangerouslySetInnerHTML={{ __html: setup.qr }} />
      <form action={action} className="space-y-3">
        <p className="text-sm">
          1. Scan the code with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…).
          <br />
          Can&apos;t scan? Enter this key: <code className="select-all break-all font-mono text-xs">{setup.secret}</code>
        </p>
        <label className="block">
          <span className="field-label">2. Type the 6-digit code it shows</span>
          <input name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="field w-40 font-mono text-lg tracking-widest" />
        </label>
        <SubmitButton pendingText="Checking…">Confirm and turn on</SubmitButton>
        <Msg s={state} />
      </form>
    </div>
  );
}

export function PasswordConfirmed({ kind }: { kind: "disable" | "codes" }) {
  const [state, action] = useActionState(kind === "disable" ? disableTwoFactor : newBackupCodesAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-64">
          <span className="field-label">Your password</span>
          <PasswordInput name="password" required autoComplete="current-password" />
        </div>
        <SubmitButton className={kind === "disable" ? "btn btn-danger" : "btn btn-ghost"} pendingText="…">
          {kind === "disable" ? "Turn off two-step sign-in" : "New backup codes"}
        </SubmitButton>
      </div>
      <Msg s={state} />
      {state?.codes && <Codes codes={state.codes} />}
    </form>
  );
}

export function SignOutEverywhere() {
  const [state, setState] = useState<SecurityState>(undefined);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <button
        type="button"
        className="btn btn-ghost"
        disabled={pending}
        onClick={() => confirm("Sign out on every other phone, tablet and computer?") && start(async () => setState(await signOutEverywhere()))}
      >
        {pending ? "…" : "Sign out everywhere else"}
      </button>
      <Msg s={state} />
    </div>
  );
}
