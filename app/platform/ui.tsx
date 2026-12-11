// Small display helpers shared by the platform and licence pages (server components).

export function money(cents: number, currency: string) {
  return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
}

export function shortDate(d: Date) {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function dateTime(d: Date) {
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
}

const STATUS_STYLE: Record<string, string> = {
  active: "bg-ok/15 text-ok",
  unused: "bg-paper-2 text-ink-soft",
  suspended: "bg-gold/20 text-navy",
  cancelled: "bg-danger/15 text-danger",
  expired: "bg-danger/15 text-danger",
};

export function LicenceStatus({ status }: { status: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLE[status] ?? "bg-paper-2"}`}>{status}</span>;
}
