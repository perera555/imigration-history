import type { Profile, Trip, Visa } from "./data";

export type Alert = { what: string; date: string; daysLeft: number; tone: "expired" | "soon" | "ok" };

const DAY = 86_400_000;
const daysUntil = (date: string, today: Date) => Math.ceil((Date.parse(date + "T00:00:00Z") - Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) / DAY);

/**
 * Passport and visa expiry alerts: expired, or expiring within `soonDays` (default 180; many countries
 * require 6 months of passport validity). Visas that ended more than a year ago are history, not alerts.
 */
export function expiryAlerts(profile: Pick<Profile, "passportExpiryDate">, visas: Pick<Visa, "countryCode" | "visaType" | "expiryDate">[], today = new Date(), soonDays = 180): Alert[] {
  const out: Alert[] = [];
  const add = (what: string, date: string | null, oldestDays: number) => {
    if (!date) return;
    const d = daysUntil(date, today);
    if (d < -oldestDays || d > soonDays) return;
    out.push({ what, date, daysLeft: d, tone: d < 0 ? "expired" : "soon" });
  };
  add("Passport", profile.passportExpiryDate, Infinity);
  for (const v of visas) add(`Visa ${v.countryCode}${v.visaType ? ` (${v.visaType})` : ""}`, v.expiryDate, 365);
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

/** Trips per year, oldest first, with the countries of each year (for the timeline). */
export function tripsByYear(trips: Pick<Trip, "countryCode" | "departureDate">[]) {
  const years = new Map<string, { trips: number; countries: Set<string> }>();
  for (const t of trips) {
    const y = t.departureDate.slice(0, 4);
    const e = years.get(y) ?? { trips: 0, countries: new Set<string>() };
    e.trips++;
    e.countries.add(t.countryCode);
    years.set(y, e);
  }
  return [...years.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([year, e]) => ({ year, trips: e.trips, countries: [...e.countries].sort() }));
}

/** Countries visited with visit counts and first / last visit, most visited first. */
export function countriesVisited(trips: Pick<Trip, "countryCode" | "departureDate">[]) {
  const m = new Map<string, { visits: number; first: string; last: string }>();
  for (const t of trips) {
    const e = m.get(t.countryCode);
    if (!e) m.set(t.countryCode, { visits: 1, first: t.departureDate, last: t.departureDate });
    else {
      e.visits++;
      if (t.departureDate < e.first) e.first = t.departureDate;
      if (t.departureDate > e.last) e.last = t.departureDate;
    }
  }
  return [...m.entries()].map(([countryCode, e]) => ({ countryCode, ...e })).sort((a, b) => b.visits - a.visits || a.countryCode.localeCompare(b.countryCode));
}
