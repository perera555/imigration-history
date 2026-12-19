import { getDb } from "@/lib/db";
import { countryName } from "@/lib/countries";
import { getProfile } from "@/lib/data";
import { profileIdForShare } from "@/lib/share";
import { streamBytes } from "@/lib/stream-bytes";
import { makeZip, type ZipEntry } from "@/lib/zip";
import { ALL_PARTS, renderBoardingPassPdf, renderRecordPdf } from "@/lib/pdf/render";

type Row = { id: string; fileName: string | null; data: Buffer | null };

const ext = (fileName: string | null | undefined, fallback: string) => {
  const m = /\.([A-Za-z0-9]{1,5})$/.exec(fileName ?? "");
  return m ? `.${m[1].toLowerCase()}` : fallback;
};

/**
 * "Download everything": one ZIP with the complete travel record PDF and every stored document of the record
 * (passports, visas, boarding passes, hotel bookings). Opened with the record's share link only.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/share/[token]/download">) {
  const { token } = await ctx.params;
  const profileId = await profileIdForShare(token);
  if (!profileId) return new Response("This link no longer works.", { status: 404 });
  const profile = await getProfile(profileId);
  if (!profile) return new Response("Not found", { status: 404 });

  const sql = await getDb();
  const [passports, visaDocs, visaPages, passes, stays] = await Promise.all([
    sql<(Row & { passportNumber: string })[]>`
      select id, passport_number, file_name, data from passport_documents where profile_id = ${profileId} and complete order by created_at`,
    sql<(Row & { countryCode: string; visaNumber: string | null })[]>`
      select v.id, v.country_code, v.visa_number, d.file_name, d.data
      from visa_documents d join visas v on v.id = d.visa_id where v.profile_id = ${profileId} order by v.issue_date nulls last`,
    sql<(Row & { countryCode: string })[]>`
      select p.id, v.country_code, p.file_name, p.data
      from visa_pages p join visas v on v.id = p.visa_id where v.profile_id = ${profileId} order by v.issue_date nulls last, p.created_at`,
    sql<(Row & { flightNumber: string | null; fromAirport: string | null; toAirport: string | null })[]>`
      select id, flight_number, from_airport, to_airport, file_name, data
      from boarding_passes where profile_id = ${profileId} order by flight_date nulls last`,
    sql<(Row & { name: string })[]>`
      select id, name, file_name, data from stays where profile_id = ${profileId} and data is not null order by check_in nulls last`,
  ]);

  const entries: ZipEntry[] = [];
  // The share link counts as the owner's permission: hotels and boarding passes are included.
  const record = await renderRecordPdf(profileId, ALL_PARTS, true);
  if (record) entries.push({ name: "Complete travel record.pdf", data: record.buffer });

  for (const p of passports) if (p.data) entries.push({ name: `Passports/Passport ${p.passportNumber}${ext(p.fileName, ".pdf")}`, data: p.data });
  for (const v of visaDocs) {
    if (v.data) entries.push({ name: `Visas/${countryName(v.countryCode)} visa${v.visaNumber ? ` ${v.visaNumber}` : ""}${ext(v.fileName, ".pdf")}`, data: v.data });
  }
  for (const p of visaPages) if (p.data) entries.push({ name: `Visas/${countryName(p.countryCode)} visa page${ext(p.fileName, ".jpg")}`, data: p.data });
  for (const b of passes) {
    const label = [b.flightNumber || "Boarding pass", b.fromAirport && b.toAirport ? `${b.fromAirport}-${b.toAirport}` : ""].filter(Boolean).join(" ");
    const data = b.data ?? (await renderBoardingPassPdf(b.id, profileId))?.buffer;
    if (data) entries.push({ name: `Boarding passes/${label}${b.data ? ext(b.fileName, ".pdf") : ".pdf"}`, data });
  }
  for (const s of stays) if (s.data) entries.push({ name: `Hotels and Airbnb/${s.name}${ext(s.fileName, ".pdf")}`, data: s.data });

  const zip = makeZip(entries);
  const fileName = `${profile.fullName} - travel record`.replace(/[^\w.\- ]+/g, "_").slice(0, 80);
  return new Response(streamBytes(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${fileName}.zip"`,
      "Content-Length": String(zip.length),
      "Cache-Control": "private, no-store",
    },
  });
}
