"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { saveOrganizationSettings } from "@/lib/org-actions";

export function SettingsForm({ name, displayName, primaryColor, logoUrl, locale }: { name: string; displayName: string; primaryColor: string; logoUrl: string | null; locale: "en" | "si" }) {
  const [state, action] = useActionState(saveOrganizationSettings, undefined);
  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className="field-label">Organisation name *</span>
          <input name="name" required defaultValue={name} className="field" />
        </label>
        <label>
          <span className="field-label">Name shown to your customers</span>
          <input name="displayName" defaultValue={displayName === name ? "" : displayName} className="field" placeholder={name} />
        </label>
        <label>
          <span className="field-label">Email language</span>
          <select name="locale" defaultValue={locale} className="field">
            <option value="en">English</option>
            <option value="si">සිංහල (Sinhala)</option>
          </select>
        </label>
        <label>
          <span className="field-label">Brand colour</span>
          <span className="flex items-center gap-2">
            <input type="color" name="primaryColor" defaultValue={primaryColor || "#0b1f3a"} className="h-11 w-16 cursor-pointer rounded-lg border border-line bg-card" />
            <span className="text-sm text-ink-soft">Used for your name and logo frame</span>
          </span>
        </label>
        <div>
          <span className="field-label">Logo (PNG, JPG, WEBP or SVG, max 200 KB)</span>
          <div className="flex items-center gap-3">
            {logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- small data: URL logo
              <img src={logoUrl} alt="Current logo" className="size-12 rounded-lg border border-line bg-white object-contain p-1" />
            )}
            <input type="file" name="logo" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="text-sm" />
          </div>
          {logoUrl && (
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input type="checkbox" name="removeLogo" className="size-4" /> Remove the logo
            </label>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Saving…">Save settings</SubmitButton>
        {state?.error && <p className="text-sm font-medium text-danger">{state.error}</p>}
        {state?.ok && <p className="text-sm font-medium text-ok">✓ {state.ok}</p>}
      </div>
    </form>
  );
}
