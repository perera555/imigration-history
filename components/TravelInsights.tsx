import type { Profile, Trip, Visa } from "@/lib/data";
import { countriesVisited, expiryAlerts, tripsByYear } from "@/lib/insights";
import { countryName } from "@/lib/countries";
import { Flag } from "./Flag";

/** Expiry alerts, a trips-per-year timeline and countries visited, for one traveller. */
export function TravelInsights({ profile, trips, visas }: { profile: Profile; trips: Trip[]; visas: Visa[] }) {
  const alerts = expiryAlerts(profile, visas);
  const years = tripsByYear(trips);
  const countries = countriesVisited(trips);
  if (!alerts.length && !trips.length) return null;
  const peak = Math.max(1, ...years.map((y) => y.trips));
  return (
    <section className="space-y-4" data-insights>
      {alerts.length > 0 && (
        <div className="panel border-l-4 border-l-danger p-4" role="status" data-alerts>
          <p className="font-semibold text-navy">Documents needing attention</p>
          <ul className="mt-2 space-y-1 text-sm">
            {alerts.map((a) => (
              <li key={a.what + a.date} className={a.tone === "expired" ? "text-danger" : ""}>
                <span className="font-medium">{a.what}</span> {a.tone === "expired" ? `expired on ${a.date}` : `expires on ${a.date} (in ${a.daysLeft} day${a.daysLeft === 1 ? "" : "s"})`}
              </li>
            ))}
          </ul>
        </div>
      )}
      {trips.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel p-5">
            <h3 className="font-serif text-lg font-bold text-navy">Timeline</h3>
            <ol className="mt-3 space-y-2 text-sm" data-timeline>
              {years.map((y) => (
                <li key={y.year} className="flex items-center gap-3">
                  <span className="w-12 shrink-0 font-mono text-ink-soft">{y.year}</span>
                  <span className="h-2.5 rounded bg-gold" style={{ width: `${(y.trips / peak) * 40}%`, minWidth: 6 }} />
                  <span className="shrink-0 font-medium">{y.trips}</span>
                  <span className="flex flex-wrap gap-1">
                    {y.countries.map((c) => (
                      <Flag key={c} code={c} className="h-3.5 w-5" />
                    ))}
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div className="panel p-5">
            <h3 className="font-serif text-lg font-bold text-navy">Countries visited ({countries.length})</h3>
            <ul className="mt-3 grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2" data-countries>
              {countries.map((c) => (
                <li key={c.countryCode} className="flex items-center gap-2">
                  <Flag code={c.countryCode} className="h-4 w-6 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{countryName(c.countryCode)}</span>
                  <span className="text-ink-soft">×{c.visits}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
