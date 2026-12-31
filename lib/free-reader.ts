import isoCountries from "i18n-iso-countries";
import { COUNTRIES, NATIONALITIES, countryName } from "./countries";

/**
 * Free document reader (no AI, no API key, nothing to pay). Works on plain text: the text inside a PDF,
 * or the text the scan reader (OCR) found on a photo / scanned page. It finds:
 *  - the passport's machine-readable lines (MRZ: the two lines with <<<< at the bottom of the photo page),
 *  - labelled details ("Name:", "Date of birth:", "Passport No:", "NIC:", "Email:", …),
 *  - trips: any line with a country name and dates.
 */

export type FreeProfile = {
  fullName: string | null;
  dateOfBirth: string | null;
  sex: string | null;
  nationality: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  passportNumber: string | null;
  nationalId: string | null;
  passportIssueDate: string | null;
  passportExpiryDate: string | null;
  previousPassports: string[];
};
export type FreeTrip = {
  countryCode: string;
  city: string | null;
  departureDate: string;
  returnDate: string | null;
  purpose: string;
  passportNumber: string | null;
  notes: string | null;
};
export type FreeResult = { profile: FreeProfile; trips: FreeTrip[]; issues: string[]; found: string[] };

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const pad = (n: number) => String(n).padStart(2, "0");
const validDate = (y: number, m: number, d: number) => {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const s = `${y}-${pad(m)}-${pad(d)}`;
  const t = new Date(`${s}T00:00:00Z`);
  return t.getUTCMonth() + 1 === m ? s : null;
};

/** Every date in a piece of text, in order, as YYYY-MM-DD (day first for 01/02/2020, as on most documents). */
export function datesIn(text: string): string[] {
  const out: { at: number; v: string }[] = [];
  const re =
    /(\d{4})[./-](\d{1,2})[./-](\d{1,2})|(\d{1,2})[./-](\d{1,2})[./-](\d{4})|(\d{1,2})(?:st|nd|rd|th)?[\s\-./]*([A-Za-z]{3,9})\.?[\s\-./,]+(\d{4})|([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/g;
  for (const m of text.matchAll(re)) {
    let v: string | null = null;
    if (m[1]) v = validDate(+m[1], +m[2], +m[3]);
    else if (m[4]) v = validDate(+m[6], +m[5], +m[4]) ?? validDate(+m[6], +m[4], +m[5]);
    else if (m[7]) v = MONTHS[m[8].slice(0, 3).toLowerCase()] ? validDate(+m[9], MONTHS[m[8].slice(0, 3).toLowerCase()], +m[7]) : null;
    else if (m[10]) v = MONTHS[m[10].slice(0, 3).toLowerCase()] ? validDate(+m[12], MONTHS[m[10].slice(0, 3).toLowerCase()], +m[11]) : null;
    if (v) out.push({ at: m.index ?? 0, v });
  }
  return out.sort((a, b) => a.at - b.at).map((d) => d.v);
}

// ---------- passport MRZ ----------

const mrzYear = (yy: number, future: boolean) => {
  const now = new Date().getUTCFullYear() % 100;
  return future ? 2000 + yy : yy > now ? 1900 + yy : 2000 + yy;
};
const mrzDate = (s: string, future: boolean) => {
  const d = s.replace(/O/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/B/g, "8");
  if (!/^\d{6}$/.test(d)) return null;
  return validDate(mrzYear(+d.slice(0, 2), future), +d.slice(2, 4), +d.slice(4, 6));
};
const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const alpha3 = (code: string) => {
  const c = code.replace(/</g, "").toUpperCase();
  if (c === "D") return "DE";
  return isoCountries.alpha3ToAlpha2(c) ?? null;
};
const nationalityName = (alpha2: string | null) =>
  alpha2 ? (NATIONALITIES.find((n) => n.code === alpha2)?.name ?? countryName(alpha2)) : null;

/** Reads the two machine-readable lines of a passport photo page. */
export function readMrz(text: string) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.toUpperCase().replace(/[«‹{(\[]/g, "<").replace(/\s+/g, "").replace(/[^A-Z0-9<]/g, ""))
    .filter((l) => l.length >= 30);
  for (let i = 0; i < lines.length - 1; i++) {
    const l1 = lines[i];
    const l2 = lines[i + 1];
    if (!/^P[A-Z<]/.test(l1) || !l1.includes("<<")) continue;
    if (!/^[A-Z0-9<]{9}[0-9<]/.test(l2)) continue;
    const names = l1.slice(5).split("<<");
    const surname = names[0]?.replace(/</g, " ").trim();
    const given = (names.slice(1).join(" ") || "").replace(/</g, " ").replace(/\s+/g, " ").trim();
    const passportNumber = l2.slice(0, 9).replace(/</g, "") || null;
    const nat = alpha3(l2.slice(10, 13));
    const dob = mrzDate(l2.slice(13, 19), false);
    const sexChar = l2.charAt(20);
    const expiry = mrzDate(l2.slice(21, 27), true);
    const fullName = [given, surname].filter(Boolean).join(" ");
    return {
      fullName: fullName ? titleCase(fullName) : null,
      passportNumber,
      nationality: nationalityName(nat),
      dateOfBirth: dob,
      sex: sexChar === "M" ? "Male" : sexChar === "F" ? "Female" : null,
      passportExpiryDate: expiry,
    };
  }
  return null;
}

// ---------- labelled details ----------

const LABELS: { key: keyof FreeProfile; re: RegExp }[] = [
  { key: "fullName", re: /^(?:full\s*name|name\s*of\s*(?:the\s*)?(?:applicant|traveller|holder)|name)\s*[:\-–]\s*(.+)$/i },
  { key: "dateOfBirth", re: /(?:date\s*of\s*birth|d\.?o\.?b\.?|birth\s*date)\s*[:\-–]?\s*(.+)$/i },
  { key: "sex", re: /(?:^|\s)(?:sex|gender)\s*[:\-–]?\s*(male|female|m|f)\b/i },
  { key: "nationality", re: /nationality\s*[:\-–]?\s*([A-Za-z ]{3,40})/i },
  { key: "passportNumber", re: /passport\s*(?:no\.?|number|#)?\s*[:\-–]?\s*([A-Z]{1,2}\s?\d{6,9})/i },
  { key: "nationalId", re: /(?:nic|national\s*id(?:entity)?(?:\s*card)?|id\s*(?:no\.?|number))\s*[:\-–]?\s*(\d{9}[VvXx]|\d{12}|[A-Z0-9]{6,15})/i },
  { key: "passportIssueDate", re: /date\s*of\s*issue|issue\s*date|issued\s*on/i },
  { key: "passportExpiryDate", re: /date\s*of\s*expiry|expiry\s*date|expiration\s*date|valid\s*until|expires?/i },
  { key: "email", re: /([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i },
  { key: "phone", re: /(?:phone|tel|mobile|contact)\s*(?:no\.?|number)?\s*[:\-–]?\s*(\+?[\d\s()-]{9,18}\d)/i },
  { key: "address", re: /^(?:address|permanent\s*address|home\s*address)\s*[:\-–]\s*(.+)$/i },
];

function readLabels(lines: string[]): Partial<FreeProfile> {
  const out: Partial<FreeProfile> = {};
  lines.forEach((line, i) => {
    for (const { key, re } of LABELS) {
      if (out[key]) continue;
      const m = line.match(re);
      if (!m) continue;
      if (key === "dateOfBirth" || key === "passportIssueDate" || key === "passportExpiryDate") {
        const d = datesIn(line)[0] ?? datesIn(lines[i + 1] ?? "")[0];
        if (d) out[key] = d as never;
        continue;
      }
      let v = (m[1] ?? "").trim();
      if (key === "sex") v = /^m/i.test(v) ? "Male" : "Female";
      if (key === "passportNumber") v = v.replace(/\s+/g, "").toUpperCase();
      if (key === "nationalId") v = v.toUpperCase();
      if (key === "nationality") {
        const word = v.trim().split(/\s{2,}/)[0];
        const hit = NATIONALITIES.find((n) => word.toLowerCase().startsWith(n.name.toLowerCase()));
        if (!hit) continue;
        v = hit.name;
      }
      if (key === "fullName" && (v.length < 3 || /\d/.test(v))) continue;
      if (v) out[key] = v.slice(0, 200) as never;
    }
  });
  // Passports print "Surname" and "Given names" separately, the value after the label or on the line below.
  if (!out.fullName) {
    const nameAfter = (re: RegExp) => {
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(re);
        if (!m) continue;
        const v = (m[1] ?? "").trim() || (lines[i + 1] ?? "").trim();
        if (/^[A-Za-z][A-Za-z .'-]{1,60}$/.test(v) && !/[:]/.test(v)) return v;
      }
      return null;
    };
    const surname = nameAfter(/^(?:surname|family\s*name|last\s*name)\b[^:]*[:\-–]?\s*([A-Za-z .'-]*)$/i);
    const given = nameAfter(/^(?:given\s*names?|first\s*names?|other\s*names?|forenames?)\b[^:]*[:\-–]?\s*([A-Za-z .'-]*)$/i);
    if (surname || given) out.fullName = titleCase([given, surname].filter(Boolean).join(" "));
  }
  return out;
}

// ---------- trips ----------

const norm = (s: string) => ` ${s.toLowerCase().replace(/[^a-z]+/g, " ").trim()} `;
const ALIASES: [string, string, string?][] = [
  ["uk", "GB"], ["u k", "GB"], ["england", "GB"], ["britain", "GB"], ["great britain", "GB"], ["scotland", "GB"],
  ["london", "GB", "London"], ["manchester", "GB", "Manchester"],
  ["dubai", "AE", "Dubai"], ["abu dhabi", "AE", "Abu Dhabi"], ["sharjah", "AE", "Sharjah"], ["uae", "AE"], ["emirates", "AE"],
  ["usa", "US"], ["u s a", "US"], ["america", "US"], ["united states", "US"],
  ["netherland", "NL"], ["netherlands", "NL"], ["holland", "NL"],
  ["korea", "KR"], ["south korea", "KR"], ["russia", "RU"], ["vietnam", "VN"], ["viet nam", "VN"], ["laos", "LA"],
  ["hong kong", "HK"], ["macau", "MO"], ["taiwan", "TW"], ["iran", "IR"], ["syria", "SY"], ["turkey", "TR"], ["turkiye", "TR"],
  ["czech republic", "CZ"], ["saudi", "SA"], ["saudi arabia", "SA"], ["ksa", "SA"], ["qatar", "QA"], ["doha", "QA", "Doha"],
  ["kuwait", "KW"], ["oman", "OM"], ["muscat", "OM", "Muscat"], ["bahrain", "BH"], ["singapore", "SG"], ["maldives", "MV"],
  ["bangkok", "TH", "Bangkok"], ["kuala lumpur", "MY", "Kuala Lumpur"], ["tokyo", "JP", "Tokyo"], ["paris", "FR", "Paris"],
  ["sydney", "AU", "Sydney"], ["melbourne", "AU", "Melbourne"], ["toronto", "CA", "Toronto"], ["new delhi", "IN", "New Delhi"],
  ["chennai", "IN", "Chennai"], ["mumbai", "IN", "Mumbai"], ["colombo", "LK", "Colombo"],
];
const PLACES: { name: string; code: string; city: string | null }[] = [
  ...COUNTRIES.map((c) => ({ name: norm(c.name), code: c.code, city: null })),
  ...ALIASES.map(([n, code, city]) => ({ name: norm(n), code, city: city ?? null })),
]
  .filter((p) => p.name.trim().length >= 2)
  .sort((a, b) => b.name.length - a.name.length);

/** The countries named in a line, longest names first ("United Arab Emirates" before "Arab"). */
function placesIn(line: string) {
  let hay = norm(line);
  const found: { code: string; city: string | null; at: number }[] = [];
  for (const p of PLACES) {
    const at = hay.indexOf(p.name);
    if (at < 0) continue;
    found.push({ code: p.code, city: p.city, at });
    hay = hay.slice(0, at) + " ".repeat(p.name.length - 1) + hay.slice(at + p.name.length - 1);
  }
  return found.sort((a, b) => a.at - b.at);
}

const PURPOSES = /(tourism|tourist|holiday|vacation|business|work|employment|study|student|education|transit|visit(?:ing)?\s+(?:family|friends|relatives)|family\s+visit|conference|meeting|medical|pilgrimage|training|official|seminar)/i;
const HOME_WORDS = /\b(born|birth|issued|issue|expiry|expires|nationality|citizen|address)\b/i;

function readTrips(lines: string[], home: string | null): { trips: FreeTrip[]; issues: string[] } {
  const trips: FreeTrip[] = [];
  const issues: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (HOME_WORDS.test(line)) continue;
    let places = placesIn(line).filter((p) => p.code !== home);
    if (!places.length) continue;
    let dates = datesIn(line);
    // Country on one line, its dates on the next (common in scans).
    if (!dates.length && lines[i + 1] && !placesIn(lines[i + 1]).length) {
      dates = datesIn(lines[i + 1]);
      if (dates.length) line = `${line} ${lines[++i]}`;
    }
    if (!dates.length) continue;
    places = places.slice(0, 4);
    const purpose = line.match(PURPOSES)?.[1] ?? "";
    const passportNumber = line.match(/\b[A-Z]{1,2}\d{6,8}\b/)?.[0] ?? null;
    // Pairs of dates = several visits on one line (departure, return, departure, return…)
    const pairs: [string, string | null][] = [];
    for (let k = 0; k < dates.length; k += 2) pairs.push([dates[k], dates[k + 1] ?? null]);
    for (const [dep, retRaw] of pairs) {
      let ret = retRaw;
      let notes: string | null = null;
      if (ret && ret < dep) {
        notes = `Return date ${ret} was before departure ${dep}; please check.`;
        issues.push(`${countryName(places[0].code)}: ${notes}`);
        ret = null;
      }
      for (const p of places) {
        trips.push({
          countryCode: p.code,
          city: p.city,
          departureDate: dep,
          returnDate: ret,
          purpose: purpose ? titleCase(purpose) : "",
          passportNumber,
          notes: places.length > 1 ? `Same journey: ${places.map((x) => countryName(x.code)).join(", ")}.` : notes,
        });
      }
    }
  }
  // Same trip read twice (e.g. a heading line and a table line) is kept once.
  const seen = new Set<string>();
  return {
    trips: trips.filter((t) => {
      const k = `${t.countryCode}|${t.departureDate}|${t.returnDate}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }),
    issues,
  };
}

const LABEL_NAMES: Record<string, string> = {
  fullName: "name", dateOfBirth: "date of birth", sex: "sex", nationality: "nationality", passportNumber: "passport number",
  nationalId: "NIC", passportIssueDate: "passport issue date", passportExpiryDate: "passport expiry", email: "email",
  phone: "phone", address: "address",
};

/** Reads everything it can from the text of a document. */
export function readFreeText(text: string): FreeResult {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const mrz = readMrz(text);
  const labels = readLabels(lines);
  const pick = <K extends keyof FreeProfile>(k: K) => ((mrz as Partial<FreeProfile> | null)?.[k] ?? labels[k] ?? null) as FreeProfile[K];
  const profile: FreeProfile = {
    fullName: pick("fullName"),
    dateOfBirth: pick("dateOfBirth"),
    sex: pick("sex"),
    nationality: pick("nationality"),
    address: labels.address ?? null,
    phone: labels.phone ?? null,
    email: labels.email ?? null,
    passportNumber: pick("passportNumber"),
    nationalId: labels.nationalId ?? null,
    passportIssueDate: labels.passportIssueDate ?? null,
    passportExpiryDate: pick("passportExpiryDate"),
    previousPassports: [],
  };
  const home = NATIONALITIES.find((n) => n.name === profile.nationality)?.code ?? null;
  const { trips, issues } = readTrips(lines, mrz ? home : null);
  const found = Object.entries(profile)
    .filter(([k, v]) => LABEL_NAMES[k] && v)
    .map(([k]) => LABEL_NAMES[k]);
  if (mrz) issues.unshift("Passport details were read from the machine-readable lines (<<<) of the passport. Please check them.");
  return { profile, trips, issues, found };
}

/** Joins two readings: values already found are kept, empty ones are filled, trips are added without repeats. */
export function mergeResults(a: FreeResult, b: FreeResult): FreeResult {
  const profile = { ...a.profile };
  for (const [k, v] of Object.entries(b.profile) as [keyof FreeProfile, never][]) {
    if (!profile[k] || (Array.isArray(profile[k]) && !(profile[k] as string[]).length)) profile[k] = v;
  }
  const seen = new Set(a.trips.map((t) => `${t.countryCode}|${t.departureDate}`));
  const trips = [...a.trips, ...b.trips.filter((t) => !seen.has(`${t.countryCode}|${t.departureDate}`))];
  const found = [...new Set([...a.found, ...b.found])];
  return { profile, trips, issues: [...new Set([...a.issues, ...b.issues])], found };
}

export const PROFILE_FIELD_NAMES = LABEL_NAMES;
