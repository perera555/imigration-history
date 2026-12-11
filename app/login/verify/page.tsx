import type { Metadata } from "next";
import { VerifyForm } from "./VerifyForm";

export const metadata: Metadata = { title: "Two-step sign-in" };

export default function VerifyPage() {
  return (
    <div className="mx-auto max-w-md">
      <div className="panel p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Two-step sign-in</p>
        <h1 className="mt-1 font-serif text-2xl font-bold text-navy">Enter your code</h1>
        <p className="mb-6 mt-2 text-sm text-ink-soft">Open your authenticator app and type the 6-digit code for Immigration History. No phone? Use one of your backup codes.</p>
        <VerifyForm />
      </div>
    </div>
  );
}
