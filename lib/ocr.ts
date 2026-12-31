/**
 * Browser-only text recognition (OCR) for scanned visas: photos and scanned PDFs have no text inside,
 * so the pages are turned into images and "read". Free; the reader (~10 MB) downloads on first use.
 */

/** The text inside a PDF (empty for a scan), read in the browser — the file isn't uploaded. */
export async function pdfText(file: File): Promise<string> {
  const { getDocumentProxy, extractText } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
  const { text } = await extractText(pdf, { mergePages: true });
  return String(text);
}

/** Pages of a PDF (or a photo) as images, max `maxPages`. */
export async function fileToImages(file: File, maxPages = 10): Promise<Blob[]> {
  if (file.type.startsWith("image/")) return [file];
  const { getDocumentProxy, renderPageAsImage } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
  const out: Blob[] = [];
  for (let n = 1; n <= Math.min(pdf.numPages, maxPages); n++) {
    // Sharp image: visa stickers are small on a scanned passport page.
    const bytes = (await renderPageAsImage(pdf, n, { width: 3000, format: "png" })) as Uint8Array;
    out.push(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
  }
  return out;
}

/** An image drawn on a canvas: made smaller if huge (phone photos), turned by `turns` × 90°, in grey. */
async function toCanvas(image: Blob, turns: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(image);
  const scale = Math.min(1, 2600 / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const c = document.createElement("canvas");
  [c.width, c.height] = turns % 2 ? [h, w] : [w, h];
  const ctx = c.getContext("2d")!;
  ctx.filter = "grayscale(1) contrast(1.25)";
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
  return c;
}

/** How well a page was read: the reader's confidence, held down when it found almost no words. */
const quality = (d: { confidence: number; text: string }) =>
  d.confidence * Math.min(1, (d.text.match(/[A-Za-z0-9]{3,}/g)?.length ?? 0) / 25);

/**
 * Reads the text in each image. Photos are often taken sideways or upside down (a passport page held
 * across the phone), and then almost nothing is read: such a page is turned and read again, and the
 * best reading is kept.
 */
export async function ocrImages(images: Blob[], onProgress?: (message: string) => void): Promise<string[]> {
  const { createWorker } = await import("tesseract.js");
  onProgress?.("Loading the text reader (first time only)…");
  const worker = await createWorker("eng");
  try {
    const out: string[] = [];
    for (let i = 0; i < images.length; i++) {
      const page = images.length > 1 ? `page ${i + 1} of ${images.length}` : "the page";
      onProgress?.(`Reading ${page}…`);
      let best: { text: string; q: number } | null = null;
      for (const turns of [0, 1, 3, 2]) {
        if (turns) onProgress?.(`Reading ${page} (turning it, the photo may be sideways)…`);
        const source = await toCanvas(images[i], turns).catch(() => (turns ? null : images[i]));
        if (!source) break;
        const { data } = await worker.recognize(source);
        const q = quality(data);
        if (!best || q > best.q) best = { text: data.text, q };
        if (q >= 70) break; // read well: no need to turn it
      }
      out.push(best?.text ?? "");
    }
    return out;
  } finally {
    await worker.terminate();
  }
}
