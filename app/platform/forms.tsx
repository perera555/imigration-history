"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { PasswordInput } from "@/components/PasswordInput";
import {
  createLicenceAction,
  createOrganizationAction,
  renewLicenceAction,
  transferLicenceAction,
  type LicenceFormState,
} from "@/lib/licence-actions";
import { savePlanAction } from "@/lib/billing-actions";

type Option = { value: string; label: string };

function Result({ state }: { state: LicenceFormState }) {
  return (
    <>
      {state?.error && <p className="text-sm font-medium text-danger">{state.error}</p>}
      {state?.ok && <p className="text-sm font-medium text-ok">✓ {state.ok}</p>}
    </>
  );
}

/** The new key is shown once, with a copy button; it can't be shown again later. */
function KeyOnce({ licenceKey }: { licenceKey: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-2xl border-2 border-gold bg-gold/10 p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-navy">Licence key — shown only now</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <code className="select-all rounded-lg bg-card px-3 py-2 font-mono text-lg font-bold tracking-wider text-navy">{licenceKey}</code>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => navigator.clipboard.writeText(licenceKey).then(() => setCopied(true), () => {})}
        >
          {copied ? "Copied ✓" : "Copy"}
        </button>
      </div>
      <p className="mt-2 text-xs text-ink-soft">Only a fingerprint of the key is stored. Copy it now and send it to the customer.</p>
    </div>
  );
}

export function CreateLicenceForm({ plans, organizations }: { plans: Option[]; organizations: Option[] }) {
  const [state, action] = useActionState(createLicenceAction, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label>
          <span className="field-label">Plan *</span>
          <select name="planCode" required className="field" defaultValue="personal_pro">
            {plans.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">Valid for (months)</span>
          <input name="months" type="number" min={1} defaultValue={12} className="field" placeholder="Empty = never expires" />
        </label>
        <label>
          <span className="field-label">Assign to organisation</span>
          <select name="organizationId" className="field" defaultValue="">
            <option value="">Not yet: the customer enters the key</option>
            {organizations.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">Max accounts (optional)</span>
          <input name="maxUsers" type="number" min={1} className="field" placeholder="Plan default" />
        </label>
        <label>
          <span className="field-label">Max traveller records (optional)</span>
          <input name="maxCustomers" type="number" min={1} className="field" placeholder="Plan default" />
        </label>
        <label>
          <span className="field-label">Max devices (optional)</span>
          <input name="maxDevices" type="number" min={1} className="field" placeholder="Plan default" />
        </label>
      </div>
      <label className="block">
        <span className="field-label">Notes (internal)</span>
        <input name="notes" className="field" placeholder="e.g. invoice number, reseller" />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Creating…">Create licence</SubmitButton>
        <Result state={state} />
      </div>
      {state?.key && <KeyOnce licenceKey={state.key} />}
    </form>
  );
}

export function CreateOrganizationForm() {
  const [state, action] = useActionState(createOrganizationAction, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label>
          <span className="field-label">Organisation name *</span>
          <input name="name" required className="field" placeholder="e.g. Sunrise Travel Agency" />
        </label>
        <label>
          <span className="field-label">Edition *</span>
          <select name="kind" className="field" defaultValue="business">
            <option value="individual">Individual</option>
            <option value="business">Business</option>
            <option value="enterprise">Enterprise</option>
          </select>
        </label>
        <label>
          <span className="field-label">Owner&apos;s name</span>
          <input name="ownerName" className="field" />
        </label>
        <label>
          <span className="field-label">Owner&apos;s email *</span>
          <input name="ownerEmail" type="email" required className="field" autoComplete="off" />
        </label>
        <label>
          <span className="field-label">Owner&apos;s first password *</span>
          <PasswordInput name="password" required minLength={8} autoComplete="new-password" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Creating…">Create organisation</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

export function RenewForm({ licenceId }: { licenceId: string }) {
  const [state, action] = useActionState(renewLicenceAction.bind(null, licenceId), undefined);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label>
        <span className="field-label">Add months</span>
        <input name="months" type="number" min={1} defaultValue={12} required className="field w-32" />
      </label>
      <SubmitButton pendingText="Renewing…">Renew</SubmitButton>
      <Result state={state} />
    </form>
  );
}

export function TransferForm({ licenceId, organizations }: { licenceId: string; organizations: Option[] }) {
  const [state, action] = useActionState(transferLicenceAction.bind(null, licenceId), undefined);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="min-w-56 flex-1">
        <span className="field-label">Move to organisation</span>
        <select name="organizationId" required className="field" defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          {organizations.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <SubmitButton className="btn btn-ghost" pendingText="Moving…">
        Transfer
      </SubmitButton>
      <Result state={state} />
    </form>
  );
}

/** Prices and the Paddle price ids of one plan (the price id decides the plan of a paid subscription). */
export function PlanForm({
  code,
  monthly,
  yearly,
  paddleMonthly,
  paddleYearly,
}: {
  code: string;
  monthly: number;
  yearly: number;
  paddleMonthly: string;
  paddleYearly: string;
}) {
  const [state, action] = useActionState(savePlanAction.bind(null, code), undefined);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[repeat(4,minmax(0,1fr))_auto] sm:items-end">
      <label>
        <span className="field-label">Monthly (USD)</span>
        <input name="priceMonthly" defaultValue={monthly / 100} inputMode="decimal" className="field" />
      </label>
      <label>
        <span className="field-label">Yearly (USD)</span>
        <input name="priceYearly" defaultValue={yearly / 100} inputMode="decimal" className="field" />
      </label>
      <label>
        <span className="field-label">Paddle monthly price id</span>
        <input name="paddlePriceMonthly" defaultValue={paddleMonthly} className="field font-mono" placeholder="pri_…" spellCheck={false} />
      </label>
      <label>
        <span className="field-label">Paddle yearly price id</span>
        <input name="paddlePriceYearly" defaultValue={paddleYearly} className="field font-mono" placeholder="pri_…" spellCheck={false} />
      </label>
      <SubmitButton className="btn btn-ghost" pendingText="Saving…">
        Save
      </SubmitButton>
      {(state?.error || state?.ok) && (
        <p className={`text-sm font-medium sm:col-span-5 ${state.error ? "text-danger" : "text-ok"}`}>{state.error ?? `✓ ${state.ok}`}</p>
      )}
    </form>
  );
}
