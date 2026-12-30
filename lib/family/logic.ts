import type { Profile, Trip, Visa } from "../data";

/** Family logic without database access (shared by the pages and the tests). */

type Member = { fullName: string; relationship: string };


export type FamilyTrip = Trip & { member: string; relationship: string };

/** Everyone's trips in one list, newest first. */
export function familyTrips(records: { member: Member; trips: Trip[] }[]): FamilyTrip[] {
  return records
    .flatMap((r) => r.trips.map((t) => ({ ...t, member: r.member.fullName, relationship: r.member.relationship })))
    .sort((a, b) => b.departureDate.localeCompare(a.departureDate) || a.member.localeCompare(b.member));
}

export type TogetherTrip = { countryCode: string; from: string; to: string | null; members: { name: string; relationship: string }[]; cities: string[] };

/**
 * Trips taken together: two or more members in the same country on overlapping dates.
 * Overlapping trips are joined into one group (A overlaps B, B overlaps C → one trip of A, B and C).
 */
export function travelledTogether(trips: FamilyTrip[], today = new Date().toISOString().slice(0, 10)): TogetherTrip[] {
  const byCountry = new Map<string, FamilyTrip[]>();
  for (const t of trips) byCountry.set(t.countryCode, [...(byCountry.get(t.countryCode) ?? []), t]);
  const out: TogetherTrip[] = [];
  for (const [countryCode, list] of byCountry) {
    const sorted = [...list].sort((a, b) => a.departureDate.localeCompare(b.departureDate));
    let group: FamilyTrip[] = [];
    let groupEnd = "";
    const flush = () => {
      const names = new Map(group.map((t) => [t.member, t.relationship]));
      if (names.size >= 2) {
        const open = group.some((t) => !t.returnDate);
        out.push({
          countryCode,
          from: group[0].departureDate,
          to: open ? null : groupEnd,
          members: [...names].map(([name, relationship]) => ({ name, relationship })),
          cities: [...new Set(group.map((t) => t.city).filter((c): c is string => !!c))],
        });
      }
    };
    for (const t of sorted) {
      const end = t.returnDate ?? today;
      if (group.length && t.departureDate <= groupEnd) {
        group.push(t);
        if (end > groupEnd) groupEnd = end;
      } else {
        flush();
        group = [t];
        groupEnd = end;
      }
    }
    flush();
  }
  return out.sort((a, b) => b.from.localeCompare(a.from));
}

export type FamilyAlert = { member: string; what: string; date: string; daysLeft: number; tone: "expired" | "soon" };

/** Passports (within 6 months) and visas (within 60 days) that have expired or expire soon, soonest first. */
export function familyAlerts(
  records: { member: Pick<Member, "fullName">; profile: Pick<Profile, "passportExpiryDate">; visas: Pick<Visa, "countryCode" | "visaType" | "expiryDate" | "status">[] }[],
  countryName: (code: string) => string,
  today = new Date(),
): FamilyAlert[] {
  const t = Date.parse(today.toISOString().slice(0, 10));
  const days = (d: string) => Math.round((Date.parse(d) - t) / 86_400_000);
  const out: FamilyAlert[] = [];
  for (const r of records) {
    const p = r.profile.passportExpiryDate;
    if (p && days(p) <= 180) out.push({ member: r.member.fullName, what: "Passport", date: p, daysLeft: days(p), tone: days(p) < 0 ? "expired" : "soon" });
    for (const v of r.visas) {
      if (!v.expiryDate || v.status) continue; // a visa marked "Used" / "Cancelled" needs no alert
      const d = days(v.expiryDate);
      // Only visas that are still valid or expired in the last 30 days: old visas are history, not alerts.
      if (d <= 60 && d >= -30) out.push({ member: r.member.fullName, what: `${countryName(v.countryCode)} ${v.visaType} visa`, date: v.expiryDate, daysLeft: d, tone: d < 0 ? "expired" : "soon" });
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}
