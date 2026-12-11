"use client";

import { useEffect, useState } from "react";

type PaddleJs = {
  Environment: { set: (env: string) => void };
  Initialize: (o: { token: string; eventCallback?: (e: { name?: string }) => void }) => void;
  Checkout: { open: (o: Record<string, unknown>) => void };
};
declare global {
  interface Window {
    Paddle?: PaddleJs;
  }
}

let loading: Promise<PaddleJs> | null = null;
function loadPaddle(token: string, environment: string): Promise<PaddleJs> {
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
      s.async = true;
      s.onload = () => {
        const p = window.Paddle;
        if (!p) return reject(new Error("Paddle didn't load."));
        if (environment !== "production") p.Environment.set("sandbox");
        p.Initialize({ token });
        resolve(p);
      };
      s.onerror = () => {
        loading = null;
        reject(new Error("Couldn't reach Paddle. Check the connection and try again."));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

/**
 * Opens Paddle's secure checkout for one price. The organisation id travels as custom data; the plan is
 * decided on the server from the price id when Paddle's signed webhook arrives — never from this page.
 */
export function PaddleCheckoutButton({
  priceId,
  organizationId,
  email,
  token,
  environment,
  label,
  className = "btn btn-primary w-full",
}: {
  priceId: string;
  organizationId: string;
  email: string;
  token: string;
  environment: string;
  label: string;
  className?: string;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    loadPaddle(token, environment).catch(() => {}); // warm up
  }, [token, environment]);
  return (
    <div>
      <button
        type="button"
        className={className}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const paddle = await loadPaddle(token, environment);
            paddle.Checkout.open({
              items: [{ priceId, quantity: 1 }],
              customer: { email },
              customData: { organizationId },
              settings: { successUrl: `${location.origin}/admin/billing?paid=1` },
            });
          } catch (e) {
            setError(e instanceof Error ? e.message : "Checkout failed.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Opening…" : label}
      </button>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}
