import "server-only";
import { renderToBuffer } from "@react-pdf/renderer";
import { getProfile, getTrips, getVisas, getBoardingPasses, getStays, boardingTrips, type Profile } from "@/lib/data";
import { getDb } from "@/lib/db";
import { flagPng, isSchengen } from "@/lib/countries";
import { pdfBrandForProfile } from "@/lib/branding";
import { ImmigrationPdf, type PdfBoardingPass } from "@/lib/pdf/ImmigrationPdf";
import { SingleBoardingPassPdf } from "@/lib/pdf/BoardingPassPdf";

/**
 * PDF building shared by the PDF routes and the share link's "download everything" ZIP.
 * Callers check access first; these functions only build the files.
 */

export type RecordParts = { card: boolean; record: boolean; stays?: boolean; visas: boolean; boarding?: boolean; latest?: boolean };
export const ALL_PARTS: RecordParts = { card: true, latest: true, record: true, stays: true, visas: true, boarding: true };

export async function loadFlag(code: string): Promise<string | null> {
  try {
    const res = await fetch(flagPng(code, 80), { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    return `data:image/png;base64,${bytes.toString("base64")}`;
  } catch {
    return null; // the PDF still renders, just without that flag
  }
}

/**
 * The travel record PDF. `canSeePrivate`: hotels and boarding passes are included only for the owner, admins
 * and share links. Returns null when the record doesn't exist.
 */
export async function renderRecordPdf(
  profileId: string,
  requestedParts: RecordParts,
  canSeePrivate: boolean,
): Promise<{ buffer: Buffer; profile: Profile; visasOnly: boolean } | null> {
  const parts = { ...requestedParts };
  const only = parts.record ? undefined : "visas";
  const [profile, trips, visas, passes] = await Promise.all([getProfile(profileId), getTrips(profileId), getVisas(profileId), getBoardingPasses(profileId)]);
  if (!profile) return null;
  if (!canSeePrivate) {
    parts.stays = false;
    parts.boarding = false;
  }
  const stays = parts.stays ? await getStays(profileId) : [];

  const codes = [
    ...new Set([
      ...(only && !parts.latest ? [] : trips.map((t) => t.countryCode)),
      ...(only || !trips.some((t) => isSchengen(t.countryCode)) ? [] : ["EU"]),
      ...visas.map((v) => v.countryCode),
    ]),
  ];
  const flags = Object.fromEntries(await Promise.all(codes.map(async (c) => [c, await loadFlag(c)] as const)));

  // Boarding passes: embed photo uploads (PNG/JPEG) as images in the PDF.
  let boarding: PdfBoardingPass[] = [];
  if (parts.boarding) {
    const labels = new Map(boardingTrips(trips).map((t) => [t.id, t.label]));
    const sql = await getDb();
    const images = await sql<{ id: string; mime: string; data: Buffer }[]>`select id, mime, data from boarding_passes
      where profile_id = ${profile.id} and mime in ('image/png', 'image/jpeg') and data is not null`;
    const byId = new Map(images.map((r) => [r.id, `data:${r.mime};base64,${Buffer.from(r.data).toString("base64")}`]));
    boarding = passes.map((p) => ({ ...p, image: byId.get(p.id) ?? null, tripLabel: p.tripId ? (labels.get(p.tripId) ?? null) : null }));
  }

  const brand = await pdfBrandForProfile(profile.id);
  const generatedOn = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const buffer = await renderToBuffer(
    <ImmigrationPdf profile={profile} trips={trips} visas={visas} parts={parts} boarding={boarding} stays={stays} flags={flags} generatedOn={generatedOn} brand={brand} />,
  );
  return { buffer, profile, visasOnly: !!only };
}

/** One boarding pass as a real-size PDF (203 x 83 mm). Returns null when the pass doesn't exist. */
export async function renderBoardingPassPdf(passId: string, profileId: string) {
  const [profile, passes, trips] = await Promise.all([getProfile(profileId), getBoardingPasses(profileId), getTrips(profileId)]);
  const pass = passes.find((p) => p.id === passId);
  if (!profile || !pass) return null;
  const tripLabel = pass.tripId ? (boardingTrips(trips).find((t) => t.id === pass.tripId)?.label ?? null) : null;
  const buffer = await renderToBuffer(<SingleBoardingPassPdf pass={pass} passenger={profile.fullName} tripLabel={tripLabel} />);
  return { buffer, pass };
}
