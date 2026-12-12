// Rule checks on what was read from a document, shown with the AI's own notes before anything is saved.
// Pure functions (no database), so they are unit-tested.

type P = { fullName?: string | null; dateOfBirth?: string | null; passportNumber?: string | null; passportIssueDate?: string | null; passportExpiryDate?: string | null };
type T = { countryCode: string; departureDate: string; returnDate: string | null };

const isDate = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));

export function scanChecks(profile: P | null | undefined, trips: T[], today = new Date()): string[] {
  const out: string[] = [];
  const now = today.toISOString().slice(0, 10);
  if (profile) {
    if (!profile.fullName?.trim()) out.push("No name was read — enter the traveller's full name.");
    if (profile.dateOfBirth && !isDate(profile.dateOfBirth)) out.push(`Date of birth "${profile.dateOfBirth}" is not a valid date.`);
    if (isDate(profile.dateOfBirth) && profile.dateOfBirth > now) out.push(`Date of birth ${profile.dateOfBirth} is in the future.`);
    if (isDate(profile.passportIssueDate) && isDate(profile.passportExpiryDate) && profile.passportExpiryDate <= profile.passportIssueDate) {
      out.push(`Passport expiry ${profile.passportExpiryDate} is not after its issue date ${profile.passportIssueDate}.`);
    }
    if (profile.passportNumber && !/^[A-Z0-9]{5,12}$/i.test(profile.passportNumber.replace(/\s/g, ""))) {
      out.push(`Passport number "${profile.passportNumber}" looks unusual — check every character.`);
    }
  }
  const seen = new Set<string>();
  for (const t of trips) {
    const label = `${t.countryCode} ${t.departureDate}`;
    if (!isDate(t.departureDate)) {
      out.push(`Trip to ${t.countryCode}: departure date "${t.departureDate}" is not valid.`);
      continue;
    }
    if (t.departureDate > now) out.push(`Trip ${label}: departure is in the future.`);
    if (t.returnDate && isDate(t.returnDate) && t.returnDate < t.departureDate) out.push(`Trip ${label}: return ${t.returnDate} is before departure.`);
    if (isDate(profile?.dateOfBirth) && t.departureDate < profile.dateOfBirth!) out.push(`Trip ${label}: before the date of birth.`);
    const key = `${t.countryCode}|${t.departureDate}`;
    if (seen.has(key)) out.push(`Trip ${label} appears twice.`);
    seen.add(key);
  }
  // Overlapping stays: a new trip starting before the previous one ended.
  const sorted = trips.filter((t) => isDate(t.departureDate)).sort((a, b) => a.departureDate.localeCompare(b.departureDate));
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    if (prev.returnDate && isDate(prev.returnDate) && sorted[i].departureDate < prev.returnDate && sorted[i].countryCode !== prev.countryCode) {
      out.push(`Trips overlap: ${prev.countryCode} ${prev.departureDate}–${prev.returnDate} and ${sorted[i].countryCode} ${sorted[i].departureDate}.`);
    }
  }
  return out;
}
