import Link from "next/link";
import type { Metadata } from "next";
import { DeviceData } from "./DeviceData";

export const metadata: Metadata = { title: "Install the app" };

const STEPS: { device: string; steps: string[] }[] = [
  { device: "Android (Chrome)", steps: ["Open this site in Chrome.", "Tap the ⋮ menu → “Install app” (or “Add to Home screen”).", "Open it from your home screen like any app."] },
  { device: "iPhone / iPad (Safari)", steps: ["Open this site in Safari.", "Tap the Share button (square with an arrow).", "Choose “Add to Home Screen”, then “Add”."] },
  { device: "Windows / Mac (Edge or Chrome)", steps: ["Open this site in Edge or Chrome.", "Click the install icon in the address bar (or the “Install app” button at the top of this site).", "The app opens in its own window and appears in your Start menu / Dock."] },
];

export default function InstallPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">App</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-navy">Install Immigration History</h1>
        <p className="mt-1 text-ink-soft">Use it like a normal app on your phone or computer. Records you open are saved so they still show without internet.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {STEPS.map((s) => (
          <section key={s.device} className="panel p-5">
            <h2 className="font-semibold text-navy">{s.device}</h2>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
              {s.steps.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <section className="panel space-y-3 p-6">
        <h2 className="font-serif text-xl font-bold text-navy">This device</h2>
        <DeviceData />
        <p className="text-sm text-ink-soft">
          Devices that use your organisation&apos;s licence are listed on the <Link href="/admin/licence" className="underline">Licence</Link> page, where an owner can remove them.
        </p>
      </section>
    </div>
  );
}
