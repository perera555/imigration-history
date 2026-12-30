import { Document, Font, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";

// Never split words with hyphens (e.g. "Bel-gium").
Font.registerHyphenationCallback((word) => [word]);
import {
  ageFrom,
  formatDate,
  groupForDisplay,
  travelStats,
  tripDuration,
  daysToYmd,
  formatShortDate,
  visaState,
  type Profile,
  type Trip,
  type Visa,
  type BoardingPass,
  type Stay,
} from "@/lib/data";
import { stayNights } from "@/lib/stay-kinds";
import { countryName, isSchengen } from "@/lib/countries";
import { visaTypeName } from "@/lib/visa-types";
import { BP_WIDTH, BoardingPassView } from "./BoardingPassPdf";
import { groupTravels } from "@/lib/travels";
import { latestHistory } from "@/lib/insights";

const NAVY = "#0b1f3a";
const NAVY_2 = "#13315c";
const GOLD = "#c9a54c";
const GOLD_SOFT = "#e8d49a";
const INK = "#0f1b2d";
const MUTED = "#5b6577";
const LINE = "#ddd5c3";
const PAPER = "#f7f3ea";

const s = StyleSheet.create({
  page: { paddingTop: 34, paddingBottom: 50, paddingHorizontal: 34, fontSize: 9, fontFamily: "Helvetica", color: INK },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 14 },
  eyebrow: { fontSize: 7, letterSpacing: 2, color: GOLD, fontFamily: "Helvetica-Bold" },
  title: { fontSize: 18, fontFamily: "Times-Bold", color: NAVY, marginTop: 2 },
  generated: { fontSize: 7.5, color: MUTED },

  card: { backgroundColor: NAVY, borderRadius: 12, padding: 18, borderWidth: 1.2, borderColor: GOLD },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 0.6,
    borderBottomColor: "#5d5233",
    paddingBottom: 8,
    marginBottom: 12,
  },
  cardEyebrow: { fontSize: 6.5, letterSpacing: 2.2, color: GOLD_SOFT, fontFamily: "Helvetica-Bold" },
  cardTitle: { fontSize: 14, color: GOLD_SOFT, fontFamily: "Times-Bold", marginTop: 2 },
  cardBody: { flexDirection: "row" },
  photoFrame: { width: 96, height: 120, borderRadius: 8, borderWidth: 1.5, borderColor: GOLD_SOFT, overflow: "hidden", backgroundColor: NAVY_2 },
  photo: { width: 96, height: 120, objectFit: "cover" },
  photoEmpty: { flex: 1, alignItems: "center", justifyContent: "center" },
  fields: { flex: 1, marginLeft: 18, flexDirection: "row", flexWrap: "wrap" },
  field: { width: "50%", marginBottom: 8, paddingRight: 8 },
  fieldWide: { width: "100%", marginBottom: 8 },
  label: { fontSize: 6, letterSpacing: 1.4, color: "#bba76d", fontFamily: "Helvetica-Bold", marginBottom: 2 },
  value: { fontSize: 9.5, color: "#ffffff" },
  valueMono: { fontSize: 9.5, color: "#ffffff", fontFamily: "Courier-Bold" },
  mrz: { marginTop: 8, backgroundColor: "#071427", borderRadius: 6, paddingVertical: 6, paddingHorizontal: 10 },
  mrzText: { fontFamily: "Courier", fontSize: 7.5, color: "#c5cede", letterSpacing: 1.2 },

  stats: { flexDirection: "row", marginTop: 12, marginBottom: 16 },
  stat: { flex: 1, backgroundColor: PAPER, borderRadius: 8, borderWidth: 0.6, borderColor: LINE, paddingVertical: 7, paddingHorizontal: 10, marginRight: 6 },
  statLabel: { fontSize: 6.5, letterSpacing: 1.2, color: MUTED, fontFamily: "Helvetica-Bold" },
  statValue: { fontSize: 12, fontFamily: "Times-Bold", color: NAVY, marginTop: 2 },

  sectionTitle: { fontSize: 13, fontFamily: "Times-Bold", color: NAVY, marginBottom: 6 },
  thead: { flexDirection: "row", backgroundColor: NAVY, borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  th: { color: GOLD_SOFT, fontSize: 6.5, fontFamily: "Helvetica-Bold", letterSpacing: 0.6, paddingVertical: 6, paddingHorizontal: 4 },
  group: { flexDirection: "row", borderBottomWidth: 0.6, borderBottomColor: LINE, borderLeftWidth: 0.6, borderRightWidth: 0.6, borderLeftColor: LINE, borderRightColor: LINE },
  countryCell: { flexDirection: "column", paddingVertical: 6, paddingHorizontal: 5 },
  flag: { width: 26, height: 17, borderWidth: 0.4, borderColor: "#cccccc", marginBottom: 3 },
  countryName: { fontFamily: "Helvetica-Bold", fontSize: 8.6 },
  cell: { paddingVertical: 4, paddingHorizontal: 5, fontSize: 8.2 },
  visitRow: { flexDirection: "row" },
  note: { fontSize: 6.8, color: MUTED, marginTop: 1 },

  footer: { position: "absolute", bottom: 22, left: 34, right: 34, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: MUTED },
});

// column widths (percent of table)
const W = { country: "16%", visits: "8%", dep: "15%", ret: "15%", days: "14%", purpose: "20%", passport: "12%" } as const;
const VISIT_COLS = 100 - 16 - 8; // share of width used by per-visit columns
const pct = (w: string) => `${(parseFloat(w) / VISIT_COLS) * 100}%`;

function F({ label, value, mono, wide }: { label: string; value: string | null | undefined; mono?: boolean; wide?: boolean }) {
  return (
    <View style={wide ? s.fieldWide : s.field}>
      <Text style={s.label}>{label.toUpperCase()}</Text>
      <Text style={mono ? s.valueMono : s.value}>{value || "—"}</Text>
    </View>
  );
}

function mrz(profile: Profile) {
  const parts = profile.fullName.toUpperCase().replace(/[^A-Z ]/g, "").trim().split(/\s+/);
  const surname = parts.pop() ?? "";
  const top = `P<${(profile.nationality ?? "").slice(0, 3).toUpperCase().padEnd(3, "<")}${surname}<<${parts.join("<")}`;
  const bottom = `${(profile.passportNumber ?? "").padEnd(9, "<")}<${(profile.dateOfBirth ?? "").replaceAll("-", "").slice(2)}<${(profile.sex ?? "<").charAt(0).toUpperCase()}`;
  return [top.padEnd(44, "<").slice(0, 44), bottom.padEnd(44, "<").slice(0, 44)];
}

/**
 * Boarding passes by date; flights of one journey on the same day (same booking) in travel order —
 * each starts where the previous one landed (CMB > AUH, then AUH > DUB).
 */
function travelOrder<T extends { flightDate: string | null; bookingRef: string | null; fromAirport: string | null; toAirport: string | null }>(list: T[]): T[] {
  const byDate = [...list].sort((a, b) => (a.flightDate ?? "9999").localeCompare(b.flightDate ?? "9999"));
  const out: T[] = [];
  for (const p of byDate) {
    if (out.includes(p)) continue;
    const same = byDate.filter((q) => !out.includes(q) && q.flightDate === p.flightDate && q.bookingRef && q.bookingRef === p.bookingRef);
    if (same.length < 2) {
      out.push(p);
      continue;
    }
    let cur = same.find((q) => !same.some((r) => r.toAirport && r.toAirport === q.fromAirport)) ?? same[0];
    while (cur) {
      out.push(cur);
      const next: T | undefined = same.find((q) => !out.includes(q) && q.fromAirport === cur!.toAirport) ?? same.find((q) => !out.includes(q));
      cur = next as T;
    }
  }
  return out;
}

export type PdfParts = { card: boolean; record: boolean; visas: boolean; boarding?: boolean; stays?: boolean; latest?: boolean };
export type PdfBoardingPass = BoardingPass & { image: string | null; tripLabel: string | null };

export function ImmigrationPdf({
  profile,
  trips,
  flags,
  generatedOn,
  visas = [],
  parts = { card: true, record: true, visas: true },
  boarding: boardingIn = [],
  stays = [],
  brand = null,
}: {
  /** The organisation's name / logo / colour (business editions), shown at the top and in the footer. */
  brand?: { name: string; logo: string | null; color: string | null } | null;
  /** Hotels / Airbnb homes stayed. */
  stays?: Stay[];
  /** Boarding passes (with an embedded image when the upload was a photo). */
  boarding?: PdfBoardingPass[];
  /** Which parts to include (each starts on its own page). */
  parts?: PdfParts;
  profile: Profile;
  trips: Trip[];
  visas?: Visa[];
  flags: Record<string, string | null>;
  generatedOn: string;
}) {
  const boarding = travelOrder(boardingIn);
  const age = ageFrom(profile.dateOfBirth);
  const stats = travelStats(trips);
  const groups = groupForDisplay(trips);
  const [mrz1, mrz2] = mrz(profile);
  const heading = !parts.record && parts.visas ? "Visas Held" : "Previous Immigration History";
  const titleRow = (
    <View style={s.titleRow}>
      <View>
        <Text style={s.eyebrow}>PERSONAL TRAVEL RECORD</Text>
        <Text style={s.title}>{heading}</Text>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        {brand && (
          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 3 }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
            {brand.logo && <Image src={brand.logo} style={{ width: 22, height: 22, objectFit: "contain", marginRight: 5 }} />}
            <Text style={{ fontSize: 9, fontWeight: "bold", color: brand.color ?? NAVY }}>{brand.name}</Text>
          </View>
        )}
        <Text style={s.generated}>Generated {generatedOn}</Text>
      </View>
    </View>
  );
  // Visa Record: always the last part of the full PDF (travel card -> immigration record -> visa record),
  // or the whole content of the visas-only PDF.
  const visasSection = visas.length > 0 ? (
          <View style={{ marginTop: 18 }}>
            <Text style={s.sectionTitle} minPresenceAhead={60}>
              Visa Record
            </Text>
            <View style={s.thead}>
              <Text style={[s.th, { width: "20%" }]}>COUNTRY</Text>
              <Text style={[s.th, { width: "17%" }]}>TYPE / NO.</Text>
              <Text style={[s.th, { width: "14%" }]}>ISSUED</Text>
              <Text style={[s.th, { width: "14%" }]}>EXPIRES</Text>
              <Text style={[s.th, { width: "17%" }]}>TRAVEL FROM - TO</Text>
              <Text style={[s.th, { width: "9%" }]}>ENTRIES</Text>
              <Text style={[s.th, { width: "9%" }]}>STATUS</Text>
            </View>
            {visas.map((v, i) => {
              const st = visaState(v);
              return (
                <View key={v.id} style={[s.group, i % 2 ? { backgroundColor: PAPER } : {}]} wrap={false}>
                  <View style={[s.countryCell, { width: "20%" }]}>
                    {flags[v.countryCode] && (
                      // eslint-disable-next-line jsx-a11y/alt-text
                      <Image src={flags[v.countryCode]!} style={s.flag} />
                    )}
                    <Text style={s.countryName}>{countryName(v.countryCode)}</Text>
                    {isSchengen(v.countryCode) ? <Text style={s.note}>Schengen visa (all Schengen countries)</Text> : null}
                    {v.countriesTravelled.length ? (
                      <Text style={s.note}>Travelled: {v.countriesTravelled.map(countryName).join(", ")}</Text>
                    ) : null}
                  </View>
                  <View style={[s.cell, { width: "17%" }]}>
                    <Text>{visaTypeName(v.countryCode, v.visaType)}</Text>
                    {v.visaFormat ? <Text style={s.note}>{v.visaFormat}</Text> : null}
                    {v.visaNumber ? <Text style={[s.note, { fontFamily: "Courier" }]}>{v.visaNumber}</Text> : null}
                    {v.purpose ? <Text style={s.note}>{v.purpose}</Text> : null}
                  </View>
                  <Text style={[s.cell, { width: "14%" }]}>{v.issueDate ? formatDate(v.issueDate) : "—"}</Text>
                  <Text style={[s.cell, { width: "14%" }]}>{v.expiryDate ? formatDate(v.expiryDate) : "—"}</Text>
                  <Text style={[s.cell, { width: "17%" }]}>
                    {v.travelFrom || v.travelTo ? `${formatShortDate(v.travelFrom)} to ${formatShortDate(v.travelTo)}` : "—"}
                  </Text>
                  <Text style={[s.cell, { width: "9%" }]}>
                    {v.entries ?? "—"}
                    {v.stayDays ? `\n${v.stayDays} days` : ""}
                  </Text>
                  <Text
                    style={[
                      s.cell,
                      { width: "9%", fontFamily: "Helvetica-Bold", color: st.tone === "valid" ? "#1d7a4e" : st.tone === "expired" ? "#b4232f" : MUTED },
                    ]}
                  >
                    {st.label}
                  </Text>
                </View>
              );
            })}
          </View>
  ) : (
    <View style={{ marginTop: 18 }}>
      <Text style={s.sectionTitle}>Visa Record</Text>
      <View style={[s.group, { padding: 12, borderTopWidth: 0.6, borderTopColor: LINE }]}>
        <Text style={{ color: MUTED }}>No visas recorded yet.</Text>
      </View>
    </View>
  );
  // Latest immigration history: trips of the last 12 months (or the latest year with trips), newest first.
  const latest = parts.latest ? latestHistory(trips) : null;
  const latestSection = latest ? (
    <View style={{ marginTop: 14 }}>
      <Text style={s.sectionTitle} minPresenceAhead={60}>
        Latest Immigration History
      </Text>
      <Text style={[s.generated, { marginBottom: 6 }]}>
        {latest.mode === "12m"
          ? `Last 12 months: ${formatDate(latest.from)} to ${formatDate(latest.to)}`
          : `Latest travel year: ${latest.from.slice(0, 4)} (no trips in the last 12 months)`}
      </Text>
      <View style={[s.stats, { marginTop: 0, marginBottom: 8 }]}>
        {[
          ["TRIPS", String(latest.trips.length)],
          ["COUNTRIES", String(latest.countries)],
          ["DAYS ABROAD", String(latest.daysAbroad)],
        ].map(([label, value]) => (
          <View key={label} style={s.stat}>
            <Text style={s.statLabel}>{label}</Text>
            <Text style={s.statValue}>{value}</Text>
          </View>
        ))}
      </View>
      <View style={s.thead}>
        <Text style={[s.th, { width: "28%" }]}>COUNTRY</Text>
        <Text style={[s.th, { width: "16%" }]}>DEPARTURE</Text>
        <Text style={[s.th, { width: "16%" }]}>RETURN</Text>
        <Text style={[s.th, { width: "10%" }]}>DAYS</Text>
        <Text style={[s.th, { width: "30%" }]}>PURPOSE</Text>
      </View>
      {latest.trips.map((t, i) => (
        <View key={t.id} style={[s.group, { alignItems: "center" }, i % 2 ? { backgroundColor: PAPER } : {}]} wrap={false}>
          <View style={[s.cell, { width: "28%", flexDirection: "row", alignItems: "center" }]}>
            {flags[t.countryCode] && (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={flags[t.countryCode]!} style={[s.flag, { marginBottom: 0, marginRight: 5, width: 18, height: 12 }]} />
            )}
            <Text style={{ fontFamily: "Helvetica-Bold" }}>
              {countryName(t.countryCode)}
              {t.city ? <Text style={{ fontFamily: "Helvetica", color: MUTED }}>{` · ${t.city}`}</Text> : null}
            </Text>
          </View>
          <Text style={[s.cell, { width: "16%" }]}>{formatDate(t.departureDate)}</Text>
          <Text style={[s.cell, { width: "16%" }]}>{t.returnDate ? formatDate(t.returnDate) : "Still abroad"}</Text>
          <Text style={[s.cell, { width: "10%" }]}>{tripDuration(t) ?? "—"}</Text>
          <Text style={[s.cell, { width: "30%" }]}>{t.purpose || "—"}</Text>
        </View>
      ))}
    </View>
  ) : null;

  // Hotels & Airbnb table: full stays, plus hotels typed on visits in the immigration record.
  const stayRows = [
    ...stays.map((st) => ({
      key: st.id,
      country: st.countryCode,
      name: st.name,
      kind: st.kind,
      city: st.city,
      address: st.address,
      checkIn: st.checkIn,
      checkOut: st.checkOut,
      booking: st.bookingRef,
      notes: st.notes,
    })),
    ...trips
      .filter((t) => t.stayedAt && !stays.some((st) => st.tripId === t.id && st.name.toLowerCase() === t.stayedAt!.toLowerCase()))
      .map((t) => ({
        key: `t-${t.id}`,
        country: t.countryCode,
        name: t.stayedAt!,
        kind: "From the immigration record",
        city: t.city,
        address: t.stayedAddress,
        checkIn: t.departureDate,
        checkOut: t.returnDate,
        booking: null,
        notes: null,
      })),
  ].sort((a, b) => (a.checkIn ?? "").localeCompare(b.checkIn ?? ""));
  const staysSection = (
    <View>
      <Text style={s.sectionTitle} minPresenceAhead={60}>
        Hotels &amp; Airbnb Stays
      </Text>
      <View style={s.thead}>
        <Text style={[s.th, { width: "15%" }]}>COUNTRY</Text>
        <Text style={[s.th, { width: "27%" }]}>HOTEL / HOME</Text>
        <Text style={[s.th, { width: "12%" }]}>CITY</Text>
        <Text style={[s.th, { width: "14%" }]}>CHECK-IN</Text>
        <Text style={[s.th, { width: "14%" }]}>CHECK-OUT</Text>
        <Text style={[s.th, { width: "6%" }]}>NIGHTS</Text>
        <Text style={[s.th, { width: "12%" }]}>BOOKING</Text>
      </View>
      {stayRows.length === 0 && (
        <View style={[s.group, { padding: 12 }]}>
          <Text style={{ color: MUTED }}>No hotels or Airbnb homes recorded yet.</Text>
        </View>
      )}
      {stayRows.map((r, i) => {
        const nights = stayNights(r);
        return (
          <View key={r.key} style={[s.group, i % 2 ? { backgroundColor: PAPER } : {}]} wrap={false}>
            <Text style={[s.cell, { width: "15%", fontFamily: "Helvetica-Bold" }]}>{r.country ? countryName(r.country) : "—"}</Text>
            <View style={[s.cell, { width: "27%" }]}>
              <Text style={{ fontFamily: "Helvetica-Bold" }}>{r.name}</Text>
              <Text style={s.note}>{r.kind}</Text>
              {r.address ? <Text style={s.note}>{r.address}</Text> : null}
              {r.notes ? <Text style={s.note}>{r.notes}</Text> : null}
            </View>
            <Text style={[s.cell, { width: "12%" }]}>{r.city || "—"}</Text>
            <Text style={[s.cell, { width: "14%" }]}>{r.checkIn ? formatDate(r.checkIn) : "—"}</Text>
            <Text style={[s.cell, { width: "14%" }]}>{r.checkOut ? formatDate(r.checkOut) : "—"}</Text>
            <Text style={[s.cell, { width: "6%" }]}>{nights ?? "—"}</Text>
            <Text style={[s.cell, { width: "12%", fontFamily: "Courier" }]}>{r.booking || "—"}</Text>
          </View>
        );
      })}
    </View>
  );

  // Boarding passes as a table (all flights at a glance), before the real-size passes.
  const boardingTable = flightTable(boarding);
  function flightTable(list: typeof boarding) {
    return (
    <View style={{ marginBottom: 10 }}>
      <View style={s.thead}>
        <Text style={[s.th, { width: "14%" }]}>DATE</Text>
        <Text style={[s.th, { width: "9%" }]}>FLIGHT</Text>
        <Text style={[s.th, { width: "12%" }]}>AIRLINE</Text>
        <Text style={[s.th, { width: "22%" }]}>FROM - TO</Text>
        <Text style={[s.th, { width: "6%" }]}>SEAT</Text>
        <Text style={[s.th, { width: "9%" }]}>PNR</Text>
        <Text style={[s.th, { width: "10%" }]}>FLIGHT TYPE</Text>
        <Text style={[s.th, { width: "18%" }]}>TRIP</Text>
      </View>
      {list.map((b, i) => (
        <View key={`row-${b.id}`} style={[s.group, i % 2 ? { backgroundColor: PAPER } : {}]} wrap={false}>
          <Text style={[s.cell, { width: "14%" }]}>{b.flightDate ? formatDate(b.flightDate) : "—"}</Text>
          <Text style={[s.cell, { width: "9%", fontFamily: "Courier-Bold" }]}>{b.flightNumber || "—"}</Text>
          <Text style={[s.cell, { width: "12%" }]}>{b.airline || "—"}</Text>
          {/* Where from and where to: city and airport code, e.g. Colombo (CMB) > Abu Dhabi (AUH) */}
          <Text style={[s.cell, { width: "22%" }]}>{`${b.fromCity ? `${b.fromCity} (${b.fromAirport})` : b.fromAirport || "---"} > ${b.toCity ? `${b.toCity} (${b.toAirport})` : b.toAirport || "---"}`}</Text>
          <Text style={[s.cell, { width: "6%" }]}>{b.seat || "—"}</Text>
          <Text style={[s.cell, { width: "9%", fontFamily: "Courier" }]}>{b.bookingRef || "—"}</Text>
          <Text style={[s.cell, { width: "10%" }]}>{b.direction || "—"}</Text>
          <Text style={[s.cell, { width: "18%" }]}>{b.tripLabel?.replace(/→/g, "to") ?? "Current / upcoming trip"}</Text>
        </View>
      ))}
    </View>
    );
  }

  // Boarding passes in the record PDF, travel by travel (leaving home → back home), each travel in its
  // parts (e.g. Colombo > Abu Dhabi > Dublin, then Dublin > London, then London > Abu Dhabi > Colombo):
  // the flights, then each pass small (two per row) with its scan — straight on, no empty space.
  const SMALL = 0.44;
  const pairsOf = (list: typeof boarding) => {
    const out: (typeof boarding)[] = [];
    for (let i = 0; i < list.length; i += 2) out.push(list.slice(i, i + 2));
    return out;
  };
  const { travels, undated } = groupTravels(boarding);
  const arrow = (t: string) => t.replace(/→/g, ">"); // the PDF font has no arrow character
  // A boarding pass with several flights (e.g. CMB > AUH > DUB) is one paper: show its scan once.
  const scanShown = new Set<string>();
  const showScan = (b: (typeof boarding)[number]) => {
    if (!b.image) return false;
    const key = b.bookingRef && b.fileName ? `${b.bookingRef}|${b.fileName}` : b.id;
    if (scanShown.has(key)) return false;
    scanShown.add(key);
    return true;
  };
  const smallPasses = (list: typeof boarding) =>
    pairsOf(list).map((pair) => {
          const scans = pair.filter(showScan);
          return (
            <View key={`pair-${pair[0].id}`}>
              {/* The passes in one row, their scans in the next: each row moves on only by itself. */}
              <View style={{ flexDirection: "row", marginBottom: 8 }} wrap={false}>
                {pair.map((b, i) => (
                  <View key={b.id} style={{ marginRight: i === 0 ? 10 : 0 }}>
                    <BoardingPassView pass={b} passenger={profile.fullName} tripLabel={b.tripLabel} size={SMALL} />
                  </View>
                ))}
              </View>
              {scans.length > 0 && (
                <View style={{ flexDirection: "row", marginBottom: 10 }} wrap={false}>
                  {scans.map((b, i) => (
                    // eslint-disable-next-line jsx-a11y/alt-text
                    <Image key={`scan-${b.id}`} src={b.image!} style={{ width: BP_WIDTH * SMALL, maxHeight: 150, objectFit: "contain", marginRight: i === 0 ? 10 : 0 }} />
                  ))}
                </View>
              )}
            </View>
          );
        });
  const boardingListSection =
    boarding.length > 0 ? (
      <View style={{ marginTop: 18 }}>
        <Text style={s.sectionTitle} minPresenceAhead={60}>
          Boarding Passes
        </Text>
        {travels.map((tr, ti) => (
          <View key={`travel-${ti}`} style={{ marginBottom: 12 }}>
            <View style={{ backgroundColor: NAVY, borderRadius: 6, paddingVertical: 6, paddingHorizontal: 10, marginBottom: 8 }} minPresenceAhead={80} wrap={false}>
              <Text style={{ color: "#ffffff", fontFamily: "Helvetica-Bold", fontSize: 10 }}>
                {`Travel ${ti + 1}  ·  ${arrow(tr.title)}`}
              </Text>
              <Text style={{ color: "#c9d3e3", fontSize: 7.5, marginTop: 2 }}>
                {`${tr.from ? formatDate(tr.from) : ""}${tr.to && tr.to !== tr.from ? ` - ${formatDate(tr.to)}` : ""}  ·  ${tr.parts.reduce((n, p) => n + p.flights.length, 0)} flights`}
              </Text>
            </View>
            {tr.parts.map((part, pi) => (
              <View key={`part-${ti}-${pi}`} style={{ marginBottom: 6 }}>
                <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 9, color: NAVY, marginBottom: 4 }} minPresenceAhead={60}>
                  {`${pi + 1}. ${part.label}: ${arrow(part.route)}`}
                </Text>
                {flightTable(part.flights)}
                {smallPasses(part.flights)}
              </View>
            ))}
          </View>
        ))}
        {undated.length > 0 && (
          <View>
            <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 9, color: NAVY, marginBottom: 4 }} minPresenceAhead={60}>
              Other boarding passes (no flight date)
            </Text>
            {flightTable(undated)}
            {smallPasses(undated)}
          </View>
        )}
      </View>
    ) : null;
  /** The boarding passes PDF on its own: real-size passes for printing. */
  const boardingOnly = !parts.card && !parts.record && !parts.visas && !parts.stays && !latest;

  const footer = (
    <View style={s.footer} fixed>
      <Text>
        {brand ? `${brand.name} · ` : ""}
        {profile.fullName} · Private &amp; confidential
      </Text>
      <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  );


  // Immigration record (stats + table). In the full PDF it starts right below the travel card on page 1;
  // on its own it starts a page and its table header repeats on every page.
  const recordBody = (repeatHead: boolean) => (
    <>
        <View style={s.stats}>
          {[
            ["COUNTRIES", stats.countries],
            ["TRIPS", stats.trips],
            ["TIME ABROAD", daysToYmd(stats.daysAbroad)],
            ["YEARS", stats.span],
          ].map(([label, value], i) => (
            <View key={String(label)} style={[s.stat, i === 2 ? { flex: 1.6 } : {}, i === 3 ? { marginRight: 0 } : {}]}>
              <Text style={s.statLabel}>{label}</Text>
              <Text style={s.statValue}>{String(value)}</Text>
            </View>
          ))}
        </View>

        {/* Immigration history */}
        <Text style={s.sectionTitle}>Immigration Record</Text>
        <View style={s.thead} fixed={repeatHead}>
          <Text style={[s.th, { width: W.country }]}>COUNTRY</Text>
          <Text style={[s.th, { width: W.visits, textAlign: "center" }]}>VISITS</Text>
          <Text style={[s.th, { width: W.dep }]}>DEPARTURE</Text>
          <Text style={[s.th, { width: W.ret }]}>RETURN</Text>
          <Text style={[s.th, { width: W.days }]}>DURATION</Text>
          <Text style={[s.th, { width: W.purpose }]}>PURPOSE</Text>
          <Text style={[s.th, { width: W.passport }]}>PASSPORT</Text>
        </View>
        {groups.length === 0 && (
          <View style={[s.group, { padding: 12 }]}>
            <Text style={{ color: MUTED }}>No trips recorded.</Text>
          </View>
        )}
        {groups.map((group, gi) => (
          // Continues on the next page when it doesn't fit (no empty space left at the bottom of a page);
          // a country with one or two visits stays in one piece, and each visit line is never split.
          <View key={group.countryCode} style={[s.group, gi % 2 ? { backgroundColor: PAPER } : {}]} wrap={group.visits.length > 2} minPresenceAhead={40}>
            <View style={[s.countryCell, { width: W.country }]}>
              {flags[group.countryCode] && (
                // eslint-disable-next-line jsx-a11y/alt-text
                <Image src={flags[group.countryCode]!} style={s.flag} />
              )}
              <Text style={s.countryName}>{group.countryName}</Text>
              {group.schengen ? <Text style={s.note}>Schengen visa</Text> : null}
            </View>
            <Text style={[s.cell, { width: W.visits, textAlign: "center", fontFamily: "Helvetica-Bold", paddingTop: 6 }]}>
              {group.visits.length}
            </Text>
            <View style={{ width: `${VISIT_COLS}%`, paddingVertical: 2 }}>
              {group.visits.map((trip) => (
                <View key={trip.id} style={s.visitRow} wrap={false}>
                  <Text style={[s.cell, { width: pct(W.dep) }]}>{formatDate(trip.departureDate)}</Text>
                  <Text style={[s.cell, { width: pct(W.ret) }]}>{formatDate(trip.returnDate)}</Text>
                  <Text style={[s.cell, { width: pct(W.days) }]}>{tripDuration(trip) ?? "—"}</Text>
                  <View style={[s.cell, { width: pct(W.purpose) }]}>
                    <Text>
                      {trip.purpose || "—"}
                      {trip.city ? ` (${trip.city})` : ""}
                    </Text>
                    {trip.countries ? <Text style={s.note}>Countries: {trip.countries.map(countryName).join(", ")}</Text> : null}
                    {trip.stayedAt ? (
                      <Text style={s.note}>
                        Stayed at: {trip.stayedAt}
                        {trip.stayedAddress ? `, ${trip.stayedAddress}` : ""}
                      </Text>
                    ) : null}
                    {trip.notes ? <Text style={s.note}>{trip.notes}</Text> : null}
                  </View>
                  <Text style={[s.cell, { width: pct(W.passport), fontFamily: "Courier" }]}>
                    {trip.passportNumber ?? "—"}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ))}
    </>
  );

  return (
    <Document title={`${heading} - ${profile.fullName}`} author={profile.fullName}>
      {parts.card && (
      <Page size="A4" style={s.page}>
        {titleRow}

        {/* Travel identity card */}
        <View style={s.card} wrap={false}>
          <View style={s.cardHeader}>
            <View>
              <Text style={s.cardEyebrow}>TRAVEL IDENTITY CARD</Text>
              <Text style={s.cardTitle}>{profile.fullName}</Text>
            </View>
            <Text style={[s.cardEyebrow, { alignSelf: "flex-end" }]}>
              {[profile.passportNumber, ...profile.previousPassports].filter(Boolean).join(" · ")}
            </Text>
          </View>
          <View style={s.cardBody}>
            <View style={s.photoFrame}>
              {profile.photo ? (
                // eslint-disable-next-line jsx-a11y/alt-text
                <Image src={profile.photo} style={s.photo} />
              ) : (
                <View style={s.photoEmpty}>
                  <Text style={{ color: "#8090a8", fontSize: 7 }}>NO PHOTO</Text>
                </View>
              )}
            </View>
            <View style={s.fields}>
              <F label="Full name" value={profile.fullName} wide />
              <F label="Sex" value={profile.sex} />
              <F label="Age" value={age !== null ? `${age} years (born ${formatDate(profile.dateOfBirth)})` : null} />
              <F label="Nationality" value={profile.nationality} />
              <F label="Citizenship" value={[profile.citizenship, profile.otherCitizenship].filter(Boolean).join(" / ")} />
              <F label="ID number (NIC)" value={profile.nationalId} mono />
              {profile.tin ? <F label="TIN" value={profile.tin} mono /> : null}
              <F label="Passport no." value={profile.passportNumber} mono />
              <F label="Passport issue date" value={profile.passportIssueDate ? formatDate(profile.passportIssueDate) : null} />
              <F label="Passport expiry date" value={profile.passportExpiryDate ? formatDate(profile.passportExpiryDate) : null} />
              <F label="Previous passports" value={profile.previousPassports.join(", ")} mono wide />
              <F label="Phone" value={[profile.phone, profile.phone2].filter(Boolean).join(" / ")} />
              {profile.whatsapp ? <F label="WhatsApp" value={profile.whatsapp} /> : null}
              <F label="Email" value={profile.email} />
              {profile.email2 ? <F label="Other email" value={profile.email2} /> : null}
              <F label="Address" value={profile.address} wide />
            </View>
          </View>
          <View style={s.mrz}>
            <Text style={s.mrzText}>{mrz1}</Text>
            <Text style={s.mrzText}>{mrz2}</Text>
          </View>
        </View>

        {/* Everything flows on without empty space: latest history → immigration record → visa record → hotels */}
        {latestSection}
        {parts.record && <View style={{ marginTop: 14 }}>{recordBody(false)}</View>}
        {parts.visas && visasSection}
        {parts.stays && <View style={{ marginTop: 18 }}>{staysSection}</View>}
        {parts.boarding && boardingListSection}
        {footer}
      </Page>
      )}
      {!parts.card && (parts.record || parts.visas || parts.stays || latest) && (
        <Page size="A4" style={s.page}>
          {titleRow}
          {latestSection}
          {/* The record's table header repeats on each page only when nothing follows it. */}
          {parts.record && recordBody(!parts.visas && !parts.stays)}
          {parts.visas && visasSection}
          {parts.stays && <View style={{ marginTop: parts.record || parts.visas ? 18 : 0 }}>{staysSection}</View>}
          {parts.boarding && boardingListSection}
          {footer}
        </Page>
      )}
      {parts.boarding && boardingOnly && (
        // Boarding passes PDF: real size 203 x 83 mm (575 x 235 pt), landscape A4, two per page.
        <Page size="A4" orientation="landscape" style={[s.page, { paddingHorizontal: 40 }]}>
          {titleRow}
          <Text style={s.sectionTitle}>Boarding Passes (actual size)</Text>
          <Text style={[s.note, { marginBottom: 10 }]}>Actual size 203 x 83 mm. Print at 100% (no &quot;fit to page&quot;).</Text>
          {boarding.length === 0 && <Text style={{ color: MUTED }}>No boarding passes uploaded yet.</Text>}
          {boarding.length > 0 && boardingTable}
          {boarding.map((b) => (
            <View key={b.id} wrap={false} style={{ marginBottom: 14 }}>
              <BoardingPassView pass={b} passenger={profile.fullName} tripLabel={b.tripLabel} />
            </View>
          ))}
          {footer}
        </Page>
      )}
      {parts.boarding && boardingOnly && boarding.some((b) => b.image) && (
        // Uploaded boarding pass photos, shown at boarding pass width (203 mm).
        <Page size="A4" orientation="landscape" style={[s.page, { paddingHorizontal: 40 }]}>
          <Text style={s.sectionTitle}>Uploaded boarding passes</Text>
          {boarding.filter((b) => showScan(b)).map((b) => (
            <View key={`img-${b.id}`} wrap={false} style={{ marginBottom: 14 }}>
              <Text style={s.note}>{`${b.flightNumber ?? "Boarding pass"}${b.flightDate ? ` · ${formatDate(b.flightDate)}` : ""}`}</Text>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              <Image src={b.image!} style={{ width: 575.4, maxHeight: 420, objectFit: "contain", marginTop: 4 }} />
            </View>
          ))}
          {footer}
        </Page>
      )}    </Document>
  );
}
