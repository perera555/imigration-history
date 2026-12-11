"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Answer = { allowed: boolean; message: string | null; readOnly: boolean; state: string; plan: string; canManage: boolean };

const ID_KEY = "ih-device-id";
const CHECKED_KEY = "ih-licence-checked";
const EVERY_MS = 6 * 60 * 60 * 1000;

function deviceId() {
  try {
    let id = localStorage.getItem(ID_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(ID_KEY, id);
    }
    return id;
  } catch {
    return null; // private window / storage blocked: no device registration
  }
}

function describeDevice() {
  const ua = navigator.userAgent;
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone / iPad" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const app = window.matchMedia?.("(display-mode: standalone)").matches;
  return { deviceName: `${os} · ${browser}`, platform: app ? "installed app" : "browser" };
}

/** Registers this device on the licence (every few hours) and blocks the app when no device place is free. */
export function LicenceCheck() {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const pathname = usePathname();
  useEffect(() => {
    const id = deviceId();
    if (!id) return;
    let last = 0;
    try {
      last = Number(sessionStorage.getItem(CHECKED_KEY) ?? 0);
    } catch {}
    if (Date.now() - last < EVERY_MS) return;
    fetch("/api/licence/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: id, ...describeDevice() }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((a: Answer | null) => {
        if (!a) return;
        setAnswer(a);
        if (a.allowed) {
          try {
            sessionStorage.setItem(CHECKED_KEY, String(Date.now()));
          } catch {}
        }
      })
      .catch(() => {}); // offline: try again next time
  }, []);

  // The devices page itself stays usable, so a device can be removed to make room.
  if (!answer || answer.allowed || pathname === "/admin/licence") return null;
  return (
    <div role="alertdialog" aria-modal="true" className="fixed inset-0 z-[100] grid place-items-center bg-navy/70 p-4">
      <div className="panel max-w-md p-6 text-ink">
        <h2 className="font-serif text-xl font-bold text-navy">No free device place</h2>
        <p className="mt-2 text-sm">{answer.message}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          {answer.canManage && (
            <Link href="/admin/licence" className="btn btn-primary" onClick={() => setAnswer(null)}>
              Manage devices
            </Link>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => location.reload()}>
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}
