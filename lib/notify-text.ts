// Email text for notifications in English and Sinhala. Pure (no I/O), so it is unit-tested.

export type Locale = "en" | "si";
export type ReminderItem = { traveller: string; document: string; date: string; daysLeft: number };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const TEXT = {
  en: {
    subject: (n: number) => `${n} travel document${n === 1 ? "" : "s"} expiring soon`,
    intro: (org: string) => `These travel documents in ${org} expire soon:`,
    line: (i: ReminderItem) => `${i.traveller} — ${i.document}: expires ${i.date} (${i.daysLeft === 0 ? "today" : `in ${i.daysLeft} day${i.daysLeft === 1 ? "" : "s"}`})`,
    passport: "Passport",
    visa: "Visa",
    footer: "Many countries require a passport valid for 6 months. Renew in good time.",
  },
  si: {
    subject: (n: number) => `ගමන් ලේඛන ${n}ක් ඉක්මනින් කල් ඉකුත් වේ`,
    intro: (org: string) => `${org} හි පහත ගමන් ලේඛන ඉක්මනින් කල් ඉකුත් වේ:`,
    line: (i: ReminderItem) => `${i.traveller} — ${i.document}: ${i.date} දින කල් ඉකුත් වේ (${i.daysLeft === 0 ? "අද" : `දින ${i.daysLeft}කින්`})`,
    passport: "ගමන් බලපත්‍රය",
    visa: "වීසා",
    footer: "බොහෝ රටවල් මාස 6ක වලංගු ගමන් බලපත්‍රයක් ඉල්ලා සිටී. කලින්ම අලුත් කරන්න.",
  },
} as const;

export const localeOf = (v: unknown): Locale => (v === "si" ? "si" : "en");
export const documentLabel = (locale: Locale, kind: "passport" | "visa", country?: string) =>
  kind === "passport" ? TEXT[locale].passport : `${TEXT[locale].visa} ${country ?? ""}`.trim();

/** Digest email for an organisation's expiring documents. */
export function reminderEmail(locale: Locale, orgName: string, items: ReminderItem[]) {
  const t = TEXT[locale];
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;color:#1a1a1a">
<p>${esc(t.intro(orgName))}</p>
<ul>${items.map((i) => `<li>${esc(t.line(i))}</li>`).join("")}</ul>
<p style="color:#666">${esc(t.footer)}</p></div>`;
  return { subject: t.subject(items.length), html };
}

/** Reminder step for a document: 90, 30, 7 or 0 days before expiry (null = no reminder now). */
export function reminderStep(daysLeft: number): 90 | 30 | 7 | 0 | null {
  if (daysLeft < 0 || daysLeft > 90) return null;
  if (daysLeft === 0) return 0;
  if (daysLeft <= 7) return 7;
  if (daysLeft <= 30) return 30;
  return 90;
}
