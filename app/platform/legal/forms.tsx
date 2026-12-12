"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { publishLegal } from "@/lib/legal-actions";

export function PublishLegalForm({ kind, title, body }: { kind: string; title: string; body: string }) {
  const [state, action] = useActionState(publishLegal, undefined);
  return (
    <form action={action} className="space-y-3" data-legal-form={kind}>
      <input type="hidden" name="kind" value={kind} />
      <input name="title" defaultValue={title} required className="field" aria-label="Title" />
      <textarea name="body" defaultValue={body} required rows={10} className="field font-mono text-xs" aria-label="Text" />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="requiresAcceptance" className="size-4" /> Users must accept this version
      </label>
      <SubmitButton pendingText="Publishing…">Publish new version</SubmitButton>
      {state?.error && <p className="text-sm font-medium text-danger">{state.error}</p>}
      {state?.ok && <p className="text-sm font-medium text-ok">✓ {state.ok}</p>}
    </form>
  );
}
