import "server-only";
import { renderToBuffer } from "@react-pdf/renderer";
import { isSchengen } from "@/lib/countries";
import { ALL_PARTS, loadFlag, renderRecordPdf } from "@/lib/pdf/render";
import { FamilyPdf } from "@/lib/pdf/FamilyPdf";
import { getFamilyMembers, getFamilyRecords, type FamilyMember, type FamilyRow } from "./data";

/** Family PDF and the family ZIP. Callers check access first (family viewer or the family share link). */

export async function renderFamilyPdf(family: FamilyRow) {
  const records = await getFamilyRecords(await getFamilyMembers(family.id));
  const codes = [
    ...new Set(
      records.flatMap((r) => [
        ...r.trips.map((t) => t.countryCode),
        ...r.visas.map((v) => v.countryCode),
        ...r.stays.map((s) => s.countryCode).filter((c): c is string => !!c),
        ...(r.trips.some((t) => isSchengen(t.countryCode)) ? ["EU"] : []),
      ]),
    ),
  ];
  const flags = Object.fromEntries(await Promise.all(codes.map(async (c) => [c, await loadFlag(c)] as const)));
  const generatedOn = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const buffer = await renderToBuffer(
    <FamilyPdf
      name={family.name}
      members={records.map((r) => ({ relationship: r.member.relationship, profile: r.profile, trips: r.trips, visas: r.visas, stays: r.stays }))}
      flags={flags}
      generatedOn={generatedOn}
    />,
  );
  return { buffer, records };
}

export const safeFileName = (name: string) => name.replace(/[^\w.\-() ]+/g, "_").trim().slice(0, 80) || "Family";

/**
 * Each member's own record PDF for the family ZIP. Hotels are included (the family already sees them);
 * boarding passes only for people the family manages (no sign-in of their own). Invited members' boarding
 * passes and documents stay private to them.
 */
export async function memberRecordPdf(member: FamilyMember) {
  return renderRecordPdf(member.profileId, member.hasOwnAccount ? { ...ALL_PARTS, boarding: false } : ALL_PARTS, true);
}
