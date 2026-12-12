"use client";

import { useEffect, useState } from "react";
import { clearSavedRecords, countSavedRecords } from "@/lib/device-cache";

/** Shows how many records are saved on this device for offline use, with a button to remove them. */
export function DeviceData() {
  const [count, setCount] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    countSavedRecords().then(setCount, () => setCount(0));
  }, []);
  return (
    <div className="space-y-3 text-sm">
      <p data-saved-count={count ?? ""}>
        {count === null ? "Checking this device…" : count === 0 ? "No records are saved on this device." : `${count} page${count === 1 ? "" : "s"} / PDF${count === 1 ? "" : "s"} saved on this device for offline use.`}
      </p>
      <button
        type="button"
        className="btn btn-danger"
        data-clear-saved
        onClick={async () => {
          const n = await clearSavedRecords();
          setCount(0);
          setMsg(`Removed ${n} saved item${n === 1 ? "" : "s"} from this device.`);
        }}
      >
        Remove saved records from this device
      </button>
      {msg && <p className="font-medium text-ok">✓ {msg}</p>}
      <p className="text-ink-soft">Saved records are also removed automatically when you sign out.</p>
    </div>
  );
}
