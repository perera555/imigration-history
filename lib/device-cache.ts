// Records saved for offline use live in the browser's Cache Storage ("ih-pages-*", see public/sw.js).
// These helpers run in the browser only.

/** Removes saved record pages and PDFs from this device (app files and icons are kept). */
export async function clearSavedRecords(): Promise<number> {
  if (typeof caches === "undefined") return 0;
  const keys = (await caches.keys()).filter((k) => k.startsWith("ih-pages-"));
  let removed = 0;
  for (const k of keys) {
    const c = await caches.open(k);
    removed += (await c.keys()).length;
    await caches.delete(k);
  }
  return removed;
}

/** Number of pages / PDFs saved for offline use on this device. */
export async function countSavedRecords(): Promise<number> {
  if (typeof caches === "undefined") return 0;
  let n = 0;
  for (const k of (await caches.keys()).filter((k) => k.startsWith("ih-pages-"))) n += (await (await caches.open(k)).keys()).length;
  return n;
}
