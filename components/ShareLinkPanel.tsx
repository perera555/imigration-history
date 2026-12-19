"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { createShareLink, stopShareLink, type ShareState } from "@/lib/share-actions";

const noSubscribe = () => () => {};

/** "Share my record": make, copy, renew or turn off the secret link to the record and all its documents. */
export function ShareLinkPanel({ profileId, token }: { profileId: string; token: string | null }) {
  const [state, setState] = useState<ShareState>();
  const [copied, setCopied] = useState("");
  const [pending, start] = useTransition();
  // The site's own address (known only in the browser; empty while the server renders).
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const links = token
    ? [
        {
          id: "share-download-link",
          label: "Download link",
          hint: "Clicking it downloads everything at once: the complete PDF and every document, in one ZIP file.",
          url: `${origin}/api/share/${token}/download`,
        },
        { id: "share-link", label: "Page link", hint: "Opens a page with all your details and every document.", url: `${origin}/share/${token}` },
        {
          id: "share-pdf-link",
          label: "PDF link",
          hint: "Opens the complete PDF straight away: travel card, immigration record, hotels, visas and boarding passes.",
          url: `${origin}/api/profiles/${profileId}/pdf?view=1&s=${encodeURIComponent(token)}`,
        },
      ]
    : [];

  const run = (action: (id: string) => Promise<ShareState>, ask?: string) => {
    if (ask && !window.confirm(ask)) return;
    setCopied("");
    start(async () => setState(await action(profileId)));
  };

  const copy = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(id);
    } catch {
      setState({ error: "Couldn't copy. Select the link and copy it by hand." });
    }
  };

  return (
    <section id="share" className="panel scroll-mt-24 space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Share</p>
          <h2 className="mt-1 font-serif text-xl font-bold text-navy">Share my record</h2>
        </div>
        <span className={`ml-auto rounded-full px-3 py-1 text-xs font-semibold ${token ? "bg-ok/15 text-ok" : "bg-paper-2 text-ink-soft"}`}>
          {token ? "Sharing on" : "Off"}
        </span>
      </div>
      <p className="text-sm text-ink-soft">
        Links that open your travel card, immigration history and <b>every PDF and document</b> (passports, visas,
        boarding passes, hotel bookings), view and download only. Anyone who has a link can open it, without signing in,
        so send it only to people you trust. Turn sharing off at any time and both links stop working.
      </p>

      {token ? (
        <div className="space-y-3">
          {links.map((l) => (
            <div key={l.id} className="space-y-1.5">
              <label htmlFor={l.id} className="block text-sm font-semibold text-navy">
                {l.label} <span className="font-normal text-ink-soft">· {l.hint}</span>
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id={l.id}
                  readOnly
                  value={l.url}
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2 font-mono text-sm"
                />
                <button type="button" onClick={() => copy(l.id, l.url)} className="btn btn-gold">
                  {copied === l.id ? "Copied ✓" : "Copy link"}
                </button>
                <a href={l.url} target="_blank" rel="noopener" className="btn btn-ghost">
                  Open
                </a>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending} className="btn btn-ghost" onClick={() => run(createShareLink, "Make new links? The old links will stop working.")}>
              Make new links
            </button>
            <button type="button" disabled={pending} className="btn btn-danger" onClick={() => run(stopShareLink, "Turn sharing off? Both links will stop working.")}>
              Turn off sharing
            </button>
          </div>
        </div>
      ) : (
        <button type="button" disabled={pending} className="btn btn-gold" onClick={() => run(createShareLink)}>
          {pending ? "Making link…" : "Create share link"}
        </button>
      )}

      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </section>
  );
}
