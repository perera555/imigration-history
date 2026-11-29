import "server-only";
import { extractText, getDocumentProxy } from "unpdf";
import { AIRLINES } from "./airlines";

export type BoardingDetails = {
  airline: string | null;
  flightNumber: string | null;
  fromAirport: string | null;
  toAirport: string | null;
  flightDate: string | null;
  seat: string | null;
  bookingRef: string | null;
};

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n: number) => String(n).padStart(2, "0");

function findDate(t: string): string | null {
  let m = t.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  // "16 OCT 2023"; on scans the month's first letter can come out as Q or 0 ("19 QCT 2023").
  for (const mm of t.matchAll(/\b(\d{1,2})[\s\-]?([A-Za-z0Q][A-Za-z]{2})[a-z]*[\s\-,]*(\d{4}|\d{2})\b/g)) {
    const mon = MONTHS[mm[2].toLowerCase()] ?? MONTHS[mm[2].replace(/^[0Q]/i, "o").toLowerCase()];
    if (!mon || Number(mm[1]) < 1 || Number(mm[1]) > 31) continue;
    const y = mm[3].length === 2 ? 2000 + Number(mm[3]) : Number(mm[3]);
    if (y < 1980 || y > 2100) continue;
    return `${y}-${pad(mon)}-${pad(Number(mm[1]))}`;
  }
  m = t.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/);
  if (m) return `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  // A scan can read the month's letters as look-alike digits, all run together: "16 OCT 2023" → "160072023".
  // Only accepted as day + month + a full year (19xx / 20xx), so ordinary numbers aren't taken for dates.
  const look: Record<string, string> = { O: "O0Q", C: "C0(G", T: "T7", I: "I1l", S: "S5", B: "B8", G: "G6", Z: "Z2", A: "A4", E: "E3", L: "L1" };
  for (const [name, mon] of Object.entries(MONTHS)) {
    const fuzzy = name.toUpperCase().split("").map((ch) => `[${(look[ch] ?? ch).replace(/[(]/g, "\\(")}]`).join("");
    const f = t.match(new RegExp(`(?:^|[^0-9])(\\d{1,2})\\s?${fuzzy}\\s?((?:19|20)\\d{2})(?![0-9])`, "i"));
    if (f && Number(f[1]) >= 1 && Number(f[1]) <= 31) return `${f[2]}-${pad(mon)}-${pad(Number(f[1]))}`;
  }
  return null;
}

/**
 * A date printed without a year ("29OCT", or "290CT" when the scan reads O as 0): the most recent
 * such day, up to two months ahead. The form then takes the year of the visit on that day.
 */
function dateWithoutYear(t: string, today = new Date()): string | null {
  const m = t.match(/\b(\d{1,2})\s?([A-Z0][A-Z]{2})\b/);
  if (!m) return null;
  const month = MONTHS[m[2].replace(/^0/, "O").toLowerCase()];
  const day = Number(m[1]);
  if (!month || day < 1 || day > 31) return null;
  const limit = today.getTime() + 60 * 86_400_000;
  let year = today.getUTCFullYear();
  if (Date.UTC(year, month - 1, day) > limit) year--;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Reads an e-boarding pass PDF that contains text. Returns null when there's no readable text. */
export async function readBoardingPdf(bytes: Uint8Array): Promise<BoardingDetails | null> {
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  return parseBoardingText(String(text));
}

/**
 * Known airlines' flight numbers in the text, in order, e.g. "MH0178", "MHO754" (a scan reads 0 as O),
 * "BA 829". Returned as [whole, code, number] with the number cleaned (MH754, not MHO754).
 */
function knownFlights(t: string): (RegExpMatchArray & { index: number })[] {
  const out: (RegExpMatchArray & { index: number })[] = [];
  for (const m of t.matchAll(/\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?([0-9OIl]{2,5})\b/g)) {
    if (!AIRLINES[m[1]]) continue;
    const digits = m[2].replace(/O/g, "0").replace(/[Il]/g, "1");
    if (!/^\d+$/.test(digits) || !/\d/.test(m[2])) continue;
    const number = digits.replace(/^0+(?=\d)/, "").slice(-4);
    const fixed = Object.assign([m[0], m[1], number], { index: m.index ?? 0, input: t }) as RegExpMatchArray & { index: number };
    out.push(fixed);
  }
  return out;
}

/**
 * Every flight in boarding pass text: a scanned page can hold two or more boarding passes
 * (e.g. MH178 CMB to KUL and MH754 KUL to PNH). Each flight is read from its own part of the text.
 */
export function parseBoardingLegs(raw: string): BoardingDetails[] {
  const t = raw.replace(/[ \t]+/g, " ");
  const flights = knownFlights(t);
  // The same flight printed twice (main part and stub) is one flight.
  const firsts = flights.filter((f, i) => flights.findIndex((g) => g[1] + g[2] === f[1] + f[2]) === i);
  if (firsts.length < 2) {
    const one = parseBoardingText(raw);
    return one ? [one] : [];
  }
  const whole = parseBoardingText(raw);
  return firsts
    .map((f, i): BoardingDetails | null => {
      // From this flight number (the first one: from the top of the page) to the next flight —
      // never into the previous boarding pass, so each flight keeps its own seat and date.
      const start = i === 0 ? 0 : f.index;
      const end = i + 1 < firsts.length ? firsts[i + 1].index : t.length;
      const part = parseBoardingText(t.slice(start, end));
      if (!part) return null;
      return {
        ...part,
        airline: AIRLINES[f[1]] ?? part.airline,
        flightNumber: `${f[1]}${f[2]}`,
        // Shared by all the flights on the page when only printed once.
        bookingRef: part.bookingRef ?? whole?.bookingRef ?? null,
      };
    })
    .filter((d): d is BoardingDetails => !!d);
}

/** Flight details from boarding pass text (from the PDF, or read from a scan / photo). */
export function parseBoardingText(raw: string): BoardingDetails | null {
  const t = raw.replace(/[ \t]+/g, " ");
  if (t.replace(/\s/g, "").length < 20) return null;

  const flight =
    t.match(/(?:flight|flt)\s*(?:no\.?|number)?\s*[:\-]?\s*([A-Z0-9]{2})\s?(\d{2,4})\b/i) ??
    // A known airline's code followed by the number (e.g. "BA 829", "EY393"; on scans "MHO754" = MH0754).
    knownFlights(t)[0] ??
    t.match(/\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{3,4})\b/);
  const route =
    // "DUB > LHR", "CMB → AUH", "CMB-AUH", "CMB to AUH" — on scans a small "to" can come out as "." ("CMB . KUL")
    t.match(/\b([A-Z]{3})\s*(?:→|->|>|›|»|–|-|to|\/)\s*([A-Z]{3})\b/) ??
    t.match(/\b([A-Z]{3}) [.·,] ([A-Z]{3})\b/) ??
    (() => {
      const from = t.match(/(?:from|origin|departure)\s*[:\-]?\s*.*?\(?\b([A-Z]{3})\b\)?/i);
      const to = t.match(/(?:to|destination|arrival)\s*[:\-]?\s*.*?\(?\b([A-Z]{3})\b\)?/i);
      return from && to ? ([null, from[1], to[1]] as unknown as RegExpMatchArray) : null;
    })();
  const code = flight?.[1]?.toUpperCase() ?? null;

  const details: BoardingDetails = {
    airline: (code && AIRLINES[code]) ?? t.match(/\b([A-Z][a-z]+ (?:Airlines|Airways|Air))\b/)?.[1] ?? null,
    flightNumber: flight ? `${flight[1].toUpperCase()}${flight[2]}` : null,
    fromAirport: route?.[1] ?? null,
    toAirport: route?.[2] ?? null,
    flightDate: findDate(t) ?? dateWithoutYear(t),
    // "SEAT 27D", the seat printed under the "SEAT" label, or (the label unreadable) a lone seat like 17E.
    seat:
      (
        t.match(/seat\s*(?:no\.?)?\s*[:\-]?\s*(\d{1,2}[A-K])\b/i) ??
        t.match(/seat[^]{0,80}?\b(\d{1,2}[A-K])\b/i) ??
        t.match(/(?:^|\s)([1-9]\d?[A-K])(?=\s|$)/m)
      )?.[1]?.toUpperCase() ?? null,
    bookingRef:
      (t.match(/(?:pnr|booking\s*(?:ref(?:erence)?|code)|confirmation|record locator)\s*[:\-#]?\s*([A-Z0-9]{5,8})\b/i) ??
        // Airport boarding passes: the 6-character booking code printed just before "SEQ".
        t.match(/\b((?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{6})\s+SEQ\b/))?.[1]?.toUpperCase() ?? null,
  };
  // Just one stray "flight number" and nothing else (e.g. the back of a boarding pass with a bag tag): nothing read.
  const found = [details.fromAirport, details.flightDate, details.seat, details.bookingRef].filter(Boolean).length;
  if (found === 0 && !(code && AIRLINES[code])) return null;
  return details;
}
