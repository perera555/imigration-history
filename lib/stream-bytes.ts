/**
 * A stored file sent to the browser in 1 MB pieces. A reply sent all at once is limited to ~4.5 MB on the
 * live server; a streamed one isn't, so big scans (visa PDFs, whole passports) open and download.
 */
export function streamBytes(data: Uint8Array | Buffer): ReadableStream<Uint8Array> {
  const bytes = new Uint8Array(data);
  const PIECE = 1024 * 1024;
  let at = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (at >= bytes.length) return controller.close();
      controller.enqueue(bytes.subarray(at, Math.min(at + PIECE, bytes.length)));
      at += PIECE;
    },
  });
}
