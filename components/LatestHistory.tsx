import { formatShortDate, type Trip } from "@/lib/data";
import { latestHistory } from "@/lib/insights";
import { countryName } from "@/lib/countries";
import { Flag } from "./Flag";

const tripDays = (t: Trip) =>
  t.returnDate ? Math.round((Date.parse(t.returnDate + "T00:00:00Z") - Date.parse(t.departureDate + "T00:00:00Z")) / 86_400_000) + 1 : null;

/**
 * "Latest immigration history": the trips of the last 12 months, newest first (or, with none, the latest year
 * that has trips), with totals for that period. Renders nothing for a record without trips.
 */
export function LatestHistory({ trips }: { trips: Trip[] }) {
  const h = latestHistory(trips);
  if (!h) return null;
  const period =
    h.mode === "12m"
      ? `Last 12 months · ${formatShortDate(h.from)} – ${formatShortDate(h.to)}`
      : `Latest travel year: ${h.from.slice(0, 4)} · no trips in the last 12 months`;
  const totals = [
    { label: "Trips", value: h.trips.length },
    { label: "Countries", value: h.countries },
    { label: "Days abroad", value: h.daysAbroad },
  ];

  return (
    <section className="space-y-3" data-latest-history>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Latest immigration history</p>
        <h2 className="mt-1 font-serif text-2xl font-bold text-navy">{h.mode === "12m" ? "The last 12 months" : `Travel in ${h.from.slice(0, 4)}`}</h2>
        <p className="mt-1 text-sm text-ink-soft">{period}</p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {totals.map((t) => (
          <div key={t.label} className="panel px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-soft">{t.label}</p>
            <p className="mt-1 font-serif text-2xl font-bold text-navy tabular-nums">{t.value}</p>
          </div>
        ))}
      </div>

      {/* Wide screens: table */}
      <div className="panel hidden overflow-hidden md:block">
        <table className="w-full text-sm">
          <thead className="bg-navy text-left text-[11px] uppercase tracking-[0.14em] text-gold-soft">
            <tr>
              <th className="px-5 py-3 font-semibold">Country</th>
              <th className="px-3 py-3 font-semibold">Departure</th>
              <th className="px-3 py-3 font-semibold">Return</th>
              <th className="px-3 py-3 text-right font-semibold">Days</th>
              <th className="px-5 py-3 font-semibold">Purpose</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {h.trips.map((t) => (
              <tr key={t.id}>
                <td className="px-5 py-2.5">
                  <span className="flex items-center gap-2">
                    <Flag code={t.countryCode} className="h-4 w-6 shrink-0" />
                    <span className="font-medium text-navy">{countryName(t.countryCode)}</span>
                    {t.city && <span className="text-ink-soft">· {t.city}</span>}
                  </span>
                </td>
                <td className="px-3 py-2.5 tabular-nums">{formatShortDate(t.departureDate)}</td>
                <td className="px-3 py-2.5 tabular-nums">{t.returnDate ? formatShortDate(t.returnDate) : "Still abroad"}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{tripDays(t) ?? "—"}</td>
                <td className="px-5 py-2.5 text-ink-soft">{t.purpose || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phones: one card per trip */}
      <ul className="space-y-2 md:hidden">
        {h.trips.map((t) => (
          <li key={t.id} className="panel flex items-center gap-3 px-4 py-3">
            <Flag code={t.countryCode} className="h-5 w-7 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-navy">
                {countryName(t.countryCode)}
                {t.city ? ` · ${t.city}` : ""}
              </p>
              <p className="text-xs text-ink-soft tabular-nums">
                {formatShortDate(t.departureDate)} – {t.returnDate ? formatShortDate(t.returnDate) : "still abroad"}
                {t.purpose ? ` · ${t.purpose}` : ""}
              </p>
            </div>
            <span className="shrink-0 text-sm font-semibold tabular-nums">{tripDays(t) ? `${tripDays(t)} d` : ""}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
