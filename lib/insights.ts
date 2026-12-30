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

export type LatestHistory = {
  /** "12m": trips in the last 12 months; "year": no trips then, so the latest calendar year with trips. */
  mode: "12m" | "year";
  from: string;
  to: string;
  /** The period's trips, newest first. */
  trips: Trip[];
  countries: number;
  /** Days abroad inside the period (each trip clipped to it, both travel days counted). */
  daysAbroad: number;
};

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (iso: string) => Date.parse(iso + "T00:00:00Z");

/**
 * Latest immigration history: every trip overlapping the last 12 months (a trip still abroad counts up to
 * today). With none, the latest calendar year that has trips. Null when there are no trips at all.
 */
export function latestHistory(trips: Trip[], today = new Date()): LatestHistory | null {
  const dated = trips.filter((t) => /^\d{4}-\d{2}-\d{2}/.test(t.departureDate));
  if (!dated.length) return null;
  const todayMs = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const yearAgo = Date.UTC(today.getUTCFullYear() - 1, today.getUTCMonth(), today.getUTCDate());
  const end = (t: Trip) => Math.min(dayMs((t.returnDate ?? "").slice(0, 10)) || todayMs, todayMs);

  const pick = (fromMs: number, toMs: number) =>
    dated.filter((t) => dayMs(t.departureDate.slice(0, 10)) <= toMs && end(t) >= fromMs);

  let mode: LatestHistory["mode"] = "12m";
  let fromMs = yearAgo;
  let toMs = todayMs;
  let inPeriod = pick(fromMs, toMs);
  if (!inPeriod.length) {
    mode = "year";
    const year = Math.max(...dated.filter((t) => dayMs(t.departureDate.slice(0, 10)) <= todayMs).map((t) => Number(t.departureDate.slice(0, 4))), 0)
      || Math.max(...dated.map((t) => Number(t.departureDate.slice(0, 4))));
    fromMs = Date.UTC(year, 0, 1);
    toMs = Date.UTC(year, 11, 31);
    inPeriod = pick(fromMs, toMs);
  }

  const days = inPeriod.reduce((n, t) => {
    const a = Math.max(dayMs(t.departureDate.slice(0, 10)), fromMs);
    const b = Math.min(t.returnDate ? end(t) : Math.min(todayMs, toMs), toMs);
    return n + Math.max(0, Math.round((b - a) / DAY) + 1);
  }, 0);

  return {
    mode,
    from: isoDay(fromMs),
    to: isoDay(toMs),
    trips: [...inPeriod].sort((a, b) => b.departureDate.localeCompare(a.departureDate)),
    countries: new Set(inPeriod.map((t) => t.countryCode)).size,
    daysAbroad: days,
  };
}
