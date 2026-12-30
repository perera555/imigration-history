import Link from "next/link";
import type { Metadata } from "next";
import { DeviceData } from "./DeviceData";

export const metadata: Metadata = { title: "Install the app" };

// Installers built by .github/workflows/apps.yml and attached to the newest GitHub release (fixed file names).
const RELEASES = "https://github.com/perera555/imigration-history/releases/latest/download";
const DOWNLOADS: { device: string; file: string; label: string; note: string }[] = [
  { device: "Windows", file: "Immigration-History-Setup-Windows.exe", label: "Download for Windows", note: "Run the setup file. If Windows says “Windows protected your PC”, click More info → Run anyway." },
  { device: "Mac", file: "Immigration-History-Mac.dmg", label: "Download for Mac", note: "Open the file and drag the app to Applications. The first time, right-click the app → Open." },
  { device: "Linux", file: "Immigration-History-Linux.AppImage", label: "Download for Linux", note: "Make the file executable, then run it. A .deb for Debian / Ubuntu is on the releases page." },
  { device: "Android", file: "Immigration-History-Android.apk", label: "Download for Android", note: "Open the file on your phone and allow installing apps from your browser when asked." },
];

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
      <section className="space-y-3" id="download">
        <h2 className="font-serif text-xl font-bold text-navy">Download the app</h2>
        <p className="text-sm text-ink-soft">
          Every app opens the same service, so your records are the same on all your devices and are saved in one safe place.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {DOWNLOADS.map((d) => (
            <section key={d.device} className="panel flex flex-col gap-3 p-5">
              <h3 className="font-semibold text-navy">{d.device}</h3>
              <p className="flex-1 text-sm text-ink-soft">{d.note}</p>
              <a href={`${RELEASES}/${d.file}`} className="btn btn-gold self-start">
                {d.label}
              </a>
            </section>
          ))}
        </div>
        <p className="text-sm text-ink-soft">
          iPhone / iPad: open this site in Safari, tap Share, then “Add to Home Screen” (see below). All versions:{" "}
          <a href="https://github.com/perera555/imigration-history/releases" className="underline" target="_blank" rel="noopener noreferrer">
            releases page
          </a>
          .
        </p>
      </section>

      <h2 className="font-serif text-xl font-bold text-navy">Or install from your browser</h2>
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
