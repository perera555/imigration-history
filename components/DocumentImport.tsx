"use client";

import { useRef, useState, useTransition } from "react";
import { aiReaderReady, readDocument, readDocumentPages, type ImportProfile, type ImportTrip } from "@/lib/actions";
import { RecordForm } from "./RecordForm";

type Result = { profile: ImportProfile; trips: ImportTrip[]; issues: string[] };

const FIELD_NAMES: Record<string, string> = {
  fullName: "name",
  dateOfBirth: "date of birth",
  sex: "sex",
  nationality: "nationality",
  passportNumber: "passport number",
  nationalId: "NIC",
  passportIssueDate: "passport issue date",
  passportExpiryDate: "passport expiry date",
  email: "email",
  phone: "phone",
  address: "address",
};

/**
 * All-in-one record form: optional document upload at the top fills the travel card and the
 * country/visits form below; everything can also be typed by hand.
 *
 * Reading is free and happens in the customer's browser (nothing to pay, no key needed):
 *  1. table-style PDFs are read by the server's table reader (small files),
 *  2. the text inside the PDF is read,
 *  3. photos and scanned pages are read by the scan reader (OCR), including the passport's <<< lines.
 * If the site owner ever adds an AI key, that reader is used first.
 */
export function DocumentImport({
  profiles,
  defaultTarget,
  allowNew = true,
}: {
  profiles: { id: string; fullName: string }[];
  defaultTarget: string;
  allowNew?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [reads, setReads] = useState(0);
  const [status, setStatus] = useState<{ ok?: string; error?: string; progress?: string }>({});
  const [reading, startReading] = useTransition();

  const targets = [
    ...(allowNew ? [{ value: "new", label: "➕ New traveller" }] : []),
    ...profiles.map((p) => ({ value: p.id, label: `${p.fullName} (add to existing record)` })),
  ];

  function read(picked?: File) {
    const file = picked ?? fileRef.current?.files?.[0];
    if (!file) return setStatus({ error: "Choose a PDF or photo first." });
    const okType = file.type === "application/pdf" || file.type.startsWith("image/");
    if (!okType) return setStatus({ error: "Please choose a PDF or a photo (JPG, PNG, WEBP)." });
    setStatus({ progress: "Reading the document…" });

    startReading(async () => {
      const isPdf = file.type === "application/pdf";
      try {
        const { readFreeText, mergeResults } = await import("@/lib/free-reader");
        let found: Result | null = null;

        // A. Optional AI reader (only if the site owner set it up; otherwise skipped, costs nothing).
        if (await aiReaderReady().catch(() => false)) {
          setStatus({ progress: "Reading every page…" });
          const { pagesAsJpeg } = await import("@/lib/upload-prep");
          const fd = new FormData();
          for (const p of await pagesAsJpeg(file, 8)) fd.append("page", p);
          const r = await readDocumentPages(fd).catch(() => undefined);
          if (r && "ok" in r) found = r;
        }

        // B. Free: table-style PDF read by the server (small files only; the live server refuses big uploads).
        if (!found && isPdf && file.size <= 3.5 * 1024 * 1024) {
          const fd = new FormData();
          fd.append("document", file);
          const r = await readDocument(undefined, fd).catch(() => undefined);
          if (r && "ok" in r) found = r;
        }

        // C. Free: text inside the PDF, then the scan reader for photos / scanned pages.
        let free = readFreeText("");
        if (isPdf) {
          try {
            const { pdfText } = await import("@/lib/ocr");
            free = readFreeText(await pdfText(file));
          } catch {
            return setStatus({
              error:
                "This PDF can't be opened (it may be locked with a password or damaged). Open it on your phone or computer, choose Print → Save as PDF, and upload the new copy. Or upload a photo of the page.",
            });
          }
        }
        const nothingYet = !found?.trips.length && !free.trips.length && free.found.length < 3;
        if (nothingYet || (!isPdf && !found)) {
          const { fileToImages, ocrImages } = await import("@/lib/ocr");
          const texts = await ocrImages(await fileToImages(file, 6), (m) => setStatus({ progress: m.replace("visa", "page") }));
          free = mergeResults(free, readFreeText(texts.join("\n")));
        }

        const merged: Result = found
          ? (() => {
              const m = mergeResults({ ...found, found: [] } as never, free);
              return { profile: m.profile as ImportProfile, trips: m.trips, issues: m.issues };
            })()
          : { profile: free.profile, trips: free.trips, issues: free.issues };

        const filled = Object.keys(FIELD_NAMES).filter((k) => merged.profile[k as keyof ImportProfile]);
        if (!filled.length && !merged.trips.length) {
          setResult(null);
          return setStatus({
            error:
              "Nothing could be read from this file. For a photo: lay the page flat, use good light, and take the photo straight from above so the whole page is sharp. Or type the details below.",
          });
        }
        const missing = ["fullName", "dateOfBirth", "passportNumber", "passportExpiryDate", "nationality"]
          .filter((k) => !merged.profile[k as keyof ImportProfile])
          .map((k) => FIELD_NAMES[k]);
        setResult(merged);
        setReads((n) => n + 1);
        setStatus({
          ok:
            `✓ Filled ${[...filled.map((k) => FIELD_NAMES[k]), merged.trips.length ? `${merged.trips.length} trip${merged.trips.length === 1 ? "" : "s"}` : ""]
              .filter(Boolean)
              .join(", ")}.` + (missing.length ? ` Please type: ${missing.join(", ")}.` : " Please check everything below, then save."),
        });
      } catch (error) {
        console.error(error);
        const { isOcrStuck } = await import("@/lib/ocr");
        setStatus({
          error: isOcrStuck(error)
            ? "The photo reader couldn't load (the internet connection may be slow). Check the connection and press Read document again, or type the details below."
            : "Reading stopped because of a connection problem. Please press Read again, or type the details below.",
        });
      }
    });
  }

  return (
    <div className="space-y-8">
      <section className="panel border-dashed p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Optional · free</p>
        <h2 className="mt-1 font-serif text-xl font-bold text-navy">Fill automatically from a document</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Upload a PDF or a photo of a passport page, immigration history or travel record. The form below is filled for
          you to check. Any size works. Or skip this and type everything in by hand.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,image/*"
            onChange={(e) => e.target.files?.[0] && read(e.target.files[0])}
            className="field max-w-md file:mr-3 file:rounded-full file:border-0 file:bg-navy file:px-4 file:py-1.5 file:text-sm file:font-semibold file:text-white"
          />
          <button type="button" className="btn btn-gold" disabled={reading} onClick={() => read()}>
            {reading ? "Reading…" : "Read document"}
          </button>
        </div>
        {status.progress && reading && <p className="mt-3 text-sm text-ink-soft">{status.progress}</p>}
        {status.error && !reading && <p className="mt-3 text-sm font-medium text-danger">{status.error}</p>}
        {status.ok && !reading && <p className="mt-3 text-sm font-medium text-ok">{status.ok}</p>}
      </section>

      {result && result.issues.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900">
          <p className="font-semibold">Please check these points from the document:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {result.issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Re-mount with the read data each time a document is read */}
      <RecordForm
        key={reads}
        target={defaultTarget}
        targets={targets}
        initialProfile={result ? { ...result.profile, photo: null } : undefined}
        initialTrips={result?.trips}
        saveLabel="Save travel card & record"
      />
    </div>
  );
}
