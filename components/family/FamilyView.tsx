import Link from "next/link";
import { ageFrom, formatShortDate, stayNights, STAY_ICON, visaState } from "@/lib/data";
import { countryName } from "@/lib/countries";
import { latestHistory } from "@/lib/insights";
import { familyAlerts, familyTrips, travelledTogether, type FamilyMember, type MemberRecord } from "@/lib/family/data";
import { Flag } from "@/components/Flag";

/** Family part, read only: everything here is drawn from the members' own single records. */

const days = (from: string, to: string | null) =>
  to ? Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000) + 1 : null;

function Heading({ eyebrow, title, hint }: { eyebrow: string; title: string; hint?: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">{eyebrow}</p>
      <h2 className="mt-1 font-serif text-2xl font-bold text-navy">{title}</h2>
      {hint && <p className="mt-1 text-sm text-ink-soft">{hint}</p>}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="panel px-5 py-4 text-sm text-ink-soft">{children}</p>;
}

function Initials({ name }: { name: string }) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return <span className="grid size-full place-items-center font-serif text-lg font-bold text-[#e2c574]">{letters || "?"}</span>;
}

/** The family card: every member with photo, relationship and passport, in the navy-and-gold card style. */
export function FamilyCard({ familyId, name, members, link = true }: { familyId: string; name: string; members: FamilyMember[]; link?: boolean }) {
  return (
    <section className="id-card rounded-3xl p-5 sm:p-7" data-family-card>
      <div className="relative z-10">
        <div className="flex flex-wrap items-center gap-3 border-b border-white/15 pb-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[#e2c574]">Family travel card</p>
            <p className="mt-1 font-serif text-2xl font-bold text-white">{name}</p>
          </div>
          <span className="ml-auto rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#ecd9a4]">
            {members.length} {members.length === 1 ? "member" : "members"}
          </span>
        </div>
        {members.length ? (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {members.map((m) => {
              const age = ageFrom(m.dateOfBirth);
              const box = "flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3";
              const inner = (
                <>
                    <span className="h-16 w-13 shrink-0 overflow-hidden rounded-xl border border-[#ecd9a4]/50 bg-white/10">
                      {m.photo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={m.photo} alt="" className="size-full object-cover" />
                      ) : (
                        <Initials name={m.fullName} />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-[#e2c574]">{m.relationship}</span>
                      <span className="block truncate font-semibold text-white">{m.fullName}</span>
                      <span className="block truncate font-mono text-[11px] tracking-wider text-white/70">
                        {m.passportNumber ?? "No passport no."}
                        {age !== null ? ` · ${age} yrs` : ""}
                      </span>
                      <span className="block truncate text-[11px] text-white/60">
                        {m.nationality ?? ""}
                        {m.passportExpiryDate ? `${m.nationality ? " · " : ""}Expires ${formatShortDate(m.passportExpiryDate)}` : ""}
                      </span>
                    </span>
                </>
              );
              return (
                <li key={m.memberId}>
                  {link ? (
                    <Link href={`/family/${familyId}/members/${m.profileId}`} className={`${box} transition-colors hover:bg-white/10`}>
                      {inner}
                    </Link>
                  ) : (
                    <div className={box}>{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-white/70">No members yet. Add the first family member below.</p>
        )}
      </div>
    </section>
  );
}

export function FamilyStats({ records }: { records: MemberRecord[] }) {
  const trips = records.flatMap((r) => r.trips);
  const today = new Date().toISOString().slice(0, 10);
  const stats = [
    { label: "Members", value: records.length },
    { label: "Trips", value: trips.length },
    { label: "Countries", value: new Set(trips.map((t) => t.countryCode)).size },
    { label: "Valid visas", value: records.flatMap((r) => r.visas).filter((v) => visaState(v).tone === "valid").length },
    { label: "Hotels & stays", value: records.flatMap((r) => r.stays).length },
    { label: "Abroad now", value: records.filter((r) => r.trips.some((t) => t.departureDate <= today && (!t.returnDate || t.returnDate >= today))).length },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {stats.map((s) => (
        <div key={s.label} className="panel px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">{s.label}</p>
          <p className="mt-1 font-serif text-2xl font-bold text-navy tabular-nums">{s.value}</p>
        </div>
      ))}
    </div>
  );
}

export function FamilyAlerts({ records }: { records: MemberRecord[] }) {
  const alerts = familyAlerts(records, countryName);
  if (!alerts.length) return null;
  return (
    <section className="space-y-3">
      <Heading eyebrow="Alerts" title="Passports and visas to check" hint="Passports expiring within 6 months and visas within 60 days." />
      <ul className="grid gap-2 sm:grid-cols-2">
        {alerts.map((a, i) => (
          <li
            key={i}
            className={`panel flex items-center gap-3 border-l-4 px-4 py-3 ${a.tone === "expired" ? "border-l-danger" : "border-l-[#c9a54c]"}`}
          >
            <span className="text-xl" aria-hidden>
              {a.tone === "expired" ? "⛔" : "⏳"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-navy">
                {a.member} · {a.what}
              </span>
              <span className="block text-sm text-ink-soft">
                {a.tone === "expired" ? `Expired ${formatShortDate(a.date)}` : `Expires ${formatShortDate(a.date)} · ${a.daysLeft} days left`}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MemberChip({ name, relationship }: { name: string; relationship: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-paper-2 px-2.5 py-0.5 text-xs font-medium text-navy">
      {name.split(" ")[0]} <span className="text-ink-soft">· {relationship}</span>
    </span>
  );
}

/** Latest family history: the last 12 months for everyone (or the latest year anyone travelled). */
export function FamilyLatest({ records }: { records: MemberRecord[] }) {
  const all = familyTrips(records);
  const h = latestHistory(all);
  if (!h) return null;
  const byId = new Map(all.map((t) => [t.id, t]));
  const trips = h.trips.map((t) => byId.get(t.id)!).filter(Boolean);
  return (
    <section className="space-y-3">
      <Heading
        eyebrow="Latest family immigration history"
        title={h.mode === "12m" ? "The last 12 months" : `Travel in ${h.from.slice(0, 4)}`}
        hint={`${formatShortDate(h.from)} – ${formatShortDate(h.to)} · ${trips.length} ${trips.length === 1 ? "trip" : "trips"} · ${h.countries} ${h.countries === 1 ? "country" : "countries"}`}
      />
      <TripTable trips={trips} />
    </section>
  );
}

function TripTable({ trips }: { trips: ReturnType<typeof familyTrips> }) {
  return (
    <>
      <div className="panel hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead className="bg-navy text-left text-[11px] uppercase tracking-[0.14em] text-[#ecd9a4]">
            <tr>
              <th className="px-5 py-3 font-semibold">Member</th>
              <th className="px-3 py-3 font-semibold">Country</th>
              <th className="px-3 py-3 font-semibold">Departure</th>
              <th className="px-3 py-3 font-semibold">Return</th>
              <th className="px-3 py-3 text-right font-semibold">Days</th>
              <th className="px-3 py-3 font-semibold">Hotel</th>
              <th className="px-5 py-3 font-semibold">Purpose</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {trips.map((t) => (
              <tr key={t.id}>
                <td className="px-5 py-2.5">
                  <MemberChip name={t.member} relationship={t.relationship} />
                </td>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2">
                    <Flag code={t.countryCode} className="h-4 w-6 shrink-0" />
                    <span className="font-medium text-navy">{countryName(t.countryCode)}</span>
                    {t.city && <span className="text-ink-soft">· {t.city}</span>}
                  </span>
                </td>
                <td className="px-3 py-2.5 tabular-nums">{formatShortDate(t.departureDate)}</td>
                <td className="px-3 py-2.5 tabular-nums">{t.returnDate ? formatShortDate(t.returnDate) : "Still abroad"}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{days(t.departureDate, t.returnDate) ?? "—"}</td>
                <td className="px-3 py-2.5 text-ink-soft">{t.stayedAt || "—"}</td>
                <td className="px-5 py-2.5 text-ink-soft">{t.purpose || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-2 md:hidden">
        {trips.map((t) => (
          <li key={t.id} className="panel flex items-center gap-3 px-4 py-3">
            <Flag code={t.countryCode} className="h-5 w-7 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-navy">
                {countryName(t.countryCode)}
                {t.city ? ` · ${t.city}` : ""}
              </p>
              <p className="text-xs text-ink-soft tabular-nums">
                {formatShortDate(t.departureDate)} – {t.returnDate ? formatShortDate(t.returnDate) : "still abroad"}
                {t.stayedAt ? ` · ${t.stayedAt}` : ""}
              </p>
              <p className="mt-1">
                <MemberChip name={t.member} relationship={t.relationship} />
              </p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export function FamilyTogether({ records }: { records: MemberRecord[] }) {
  const together = travelledTogether(familyTrips(records));
  return (
    <section className="space-y-3">
      <Heading eyebrow="Travelled together" title="Family trips" hint="Two or more members in the same country on the same dates." />
      {together.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {together.map((g, i) => (
            <li key={i} className="panel flex gap-3 p-4">
              <Flag code={g.countryCode} className="h-7 w-10 shrink-0 rounded" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-navy">
                  {countryName(g.countryCode)}
                  {g.cities.length ? <span className="font-normal text-ink-soft"> · {g.cities.join(", ")}</span> : null}
                </p>
                <p className="text-sm text-ink-soft tabular-nums">
                  {formatShortDate(g.from)} – {g.to ? formatShortDate(g.to) : "still abroad"}
                </p>
                <p className="mt-2 flex flex-wrap gap-1.5">
                  {g.members.map((m) => (
                    <MemberChip key={m.name} name={m.name} relationship={m.relationship} />
                  ))}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No trips together yet. Trips show here when two or more members visit the same country on the same dates.</Empty>
      )}
    </section>
  );
}

export function FamilyHistory({ records }: { records: MemberRecord[] }) {
  const trips = familyTrips(records);
  return (
    <section className="space-y-3">
      <Heading eyebrow="Family immigration history" title="All trips" hint="Every member's trips, newest first." />
      {trips.length ? <TripTable trips={trips} /> : <Empty>No trips yet. Open a member to add their trips.</Empty>}
    </section>
  );
}

const TONE: Record<string, string> = {
  valid: "bg-ok/15 text-ok",
  expired: "bg-danger/10 text-danger",
  upcoming: "bg-[#c9a54c]/15 text-[#8a6a1f]",
  closed: "bg-paper-2 text-ink-soft",
};

export function FamilyVisas({ records }: { records: MemberRecord[] }) {
  const visas = records
    .flatMap((r) => r.visas.map((v) => ({ ...v, member: r.member.fullName, relationship: r.member.relationship })))
    .sort((a, b) => (b.issueDate ?? "").localeCompare(a.issueDate ?? ""));
  return (
    <section className="space-y-3">
      <Heading eyebrow="Visas" title="Family visas" hint="Every member's visas with their status." />
      {visas.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visas.map((v) => {
            const s = visaState(v);
            return (
              <li key={v.id} className="panel space-y-2 p-4">
                <div className="flex items-center gap-2">
                  <Flag code={v.countryCode} className="h-5 w-7 shrink-0" />
                  <p className="min-w-0 flex-1 truncate font-semibold text-navy">
                    {countryName(v.countryCode)} · {v.visaType}
                  </p>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[s.tone]}`}>{s.label}</span>
                </div>
                <p className="text-sm text-ink-soft tabular-nums">
                  {v.issueDate ? formatShortDate(v.issueDate) : "—"} – {v.expiryDate ? formatShortDate(v.expiryDate) : "—"}
                  {s.detail ? ` · ${s.detail}` : ""}
                </p>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
                  <MemberChip name={v.member} relationship={v.relationship} />
                  {v.visaFormat && <span>{v.visaFormat}</span>}
                  {v.entries && <span>· {v.entries}</span>}
                  {v.visaNumber && <span className="font-mono">· {v.visaNumber}</span>}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty>No visas yet. Open a member to add their visas.</Empty>
      )}
    </section>
  );
}

export function FamilyStays({ records }: { records: MemberRecord[] }) {
  const stays = records
    .flatMap((r) => r.stays.map((s) => ({ ...s, member: r.member.fullName, relationship: r.member.relationship })))
    .sort((a, b) => (b.checkIn ?? "").localeCompare(a.checkIn ?? ""));
  return (
    <section className="space-y-3">
      <Heading eyebrow="Hotels & stays" title="Where the family stayed" hint="Hotels, Airbnb homes and other places from every member's record." />
      {stays.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {stays.map((s) => {
            const nights = stayNights(s);
            return (
              <li key={s.id} className="panel space-y-1.5 p-4">
                <p className="flex items-center gap-2 font-semibold text-navy">
                  <span aria-hidden>{STAY_ICON[s.kind] ?? "📍"}</span>
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  {s.countryCode && <Flag code={s.countryCode} className="h-4 w-6 shrink-0" />}
                </p>
                <p className="text-sm text-ink-soft">
                  {s.kind}
                  {s.city ? ` · ${s.city}` : ""}
                  {s.countryCode ? `, ${countryName(s.countryCode)}` : ""}
                </p>
                <p className="text-sm tabular-nums text-ink-soft">
                  {s.checkIn ? formatShortDate(s.checkIn) : "—"} – {s.checkOut ? formatShortDate(s.checkOut) : "—"}
                  {nights !== null ? ` · ${nights} night${nights === 1 ? "" : "s"}` : ""}
                </p>
                {s.address && <p className="truncate text-xs text-ink-soft">{s.address}</p>}
                <p>
                  <MemberChip name={s.member} relationship={s.relationship} />
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty>No hotels or stays yet. Open a member to add the places they stayed.</Empty>
      )}
    </section>
  );
}
