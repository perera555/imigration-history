"use client";

import { useEffect, useState } from "react";

type Mode = "system" | "light" | "dark";
const NEXT: Record<Mode, Mode> = { system: "light", light: "dark", dark: "system" };
const ICON: Record<Mode, string> = { system: "🖥️", light: "☀️", dark: "🌙" };
const LABEL: Record<Mode, string> = { system: "Theme: device setting", light: "Theme: light", dark: "Theme: dark" };

function apply(mode: Mode) {
  const dark = mode === "dark" || (mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

function saved(): Mode {
  try {
    const v = localStorage.getItem("ih-theme");
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

/** Light / dark / follow-the-device switch, remembered on this device. */
export function ThemeToggle() {
  const [mode, setMode] = useState<Mode | null>(null);

  useEffect(() => {
    const m = saved();
    setMode(m); // eslint-disable-line react-hooks/set-state-in-effect -- read the saved choice after hydration
    const media = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => saved() === "system" && apply("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const current = mode ?? "system";
  return (
    <button
      type="button"
      className="grid size-9 place-items-center rounded-full text-base hover:bg-white/10"
      title={LABEL[current]}
      aria-label={LABEL[current]}
      data-theme-toggle={current}
      onClick={() => {
        const next = NEXT[current];
        try {
          localStorage.setItem("ih-theme", next);
        } catch {}
        apply(next);
        setMode(next);
      }}
    >
      {ICON[current]}
    </button>
  );
}
