"use client";

import { useEffect } from "react";
import { clearSavedRecords } from "@/lib/device-cache";

/** After signing out (?signedout=1), removes records saved for offline use, so the next person can't open them. */
export function SignedOutCleanup() {
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.get("signedout") !== "1") return;
    clearSavedRecords()
      .catch(() => {})
      .finally(() => {
        url.searchParams.delete("signedout");
        history.replaceState(history.state, "", url.pathname + url.search + url.hash);
        document.documentElement.dataset.savedCleared = "1";
      });
  }, []);
  return null;
}
