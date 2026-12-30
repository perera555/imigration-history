import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { ageFrom, formatShortDate, stayNights, visaState, type Profile, type Stay, type Trip, type Visa } from "@/lib/data";
import { countryName } from "@/lib/countries";
import { visaTypeName } from "@/lib/visa-types";
import { latestHistory } from "@/lib/insights";
import { familyAlerts, familyTrips, travelledTogether, type FamilyTrip } from "@/lib/family/logic";

/** The family PDF: the family card, alerts, latest 12 months, trips together, all trips, visas and hotels. */

const NAVY = "#0b1f3a";
const NAVY_2 = "#13315c";
const GOLD = "#c9a54c";
const GOLD_SOFT = "#e8d49a";
const INK = "#0f1b2d";
const MUTED = "#5b6577";
const LINE = "#ddd5c3";
const PAPER = "#f7f3ea";
const RED = "#b4232f";

const s = StyleSheet.create({
  page: { paddingTop: 34, paddingBottom: 50, paddingHorizontal: 34, fontSize: 9, fontFamily: "Helvetica", color: INK },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 14 },
  eyebrow: { fontSize: 7, letterSpacing: 2, color: GOLD, fontFamily: "Helvetica-Bold" },
  title: { fontSize: 18, fontFamily: "Times-Bold", color: NAVY, marginTop: 2 },
  generated: { fontSize: 7.5, color: MUTED },

  card: { backgroundColor: NAVY, borderRadius: 12, padding: 16, borderWidth: 1.2, borderColor: GOLD },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", borderBottomWidth: 0.6, borderBottomColor: "#5d5233", paddingBottom: 8, marginBottom: 10 },
  cardEyebrow: { fontSize: 6.5, letterSpacing: 2.2, color: GOLD_SOFT, fontFamily: "Helvetica-Bold" },
  cardTitle: { fontSize: 15, color: GOLD_SOFT, fontFamily: "Times-Bold", marginTop: 2 },
  cardCount: { fontSize: 8, color: GOLD_SOFT },
  members: { flexDirection: "row", flexWrap: "wrap" },
  member: { width: "50%", flexDirection: "row", paddingRight: 8, marginBottom: 8 },
  photoFrame: { width: 44, height: 55, borderRadius: 5, borderWidth: 1, borderColor: GOLD_SOFT, overflow: "hidden", backgroundColor: NAVY_2, alignItems: "center", justifyContent: "center" },
  photo: { width: 44, height: 55, objectFit: "cover" },
  initials: { fontSize: 13, fontFamily: "Times-Bold", color: GOLD_SOFT },
  memberText: { flex: 1, marginLeft: 8 },
  rel: { fontSize: 6, letterSpacing: 1.4, color: "#bba76d", fontFamily: "Helvetica-Bold" },
  name: { fontSize: 10, color: "#ffffff", fontFamily: "Helvetica-Bold", marginTop: 1 },
  small: { fontSize: 7.5, color: "#c5cede", marginTop: 1.5 },
  mono: { fontSize: 7.5, color: "#ffffff", fontFamily: "Courier-Bold", marginTop: 1.5 },

  stats: { flexDirection: "row", marginTop: 12, marginBottom: 6 },
  stat: { flex: 1, backgroundColor: PAPER, borderRadius: 8, borderWidth: 0.6, borderColor: LINE, paddingVertical: 7, paddingHorizontal: 8, marginRight: 5 },
  statLabel: { fontSize: 6, letterSpacing: 1, color: MUTED, fontFamily: "Helvetica-Bold" },
  statValue: { fontSize: 12, fontFamily: "Times-Bold", color: NAVY, marginTop: 2 },

  section: { marginTop: 16 },
  sectionTitle: { fontSize: 13, fontFamily: "Times-Bold", color: NAVY, marginBottom: 2 },
  sectionHint: { fontSize: 7.5, color: MUTED, marginBottom: 6 },
  thead: { flexDirection: "row", backgroundColor: NAVY, borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  th: { color: GOLD_SOFT, fontSize: 6.3, fontFamily: "Helvetica-Bold", letterSpacing: 0.5, paddingVertical: 6, paddingHorizontal: 4 },
  row: { flexDirection: "row", alignItems: "center", borderBottomWidth: 0.6, borderBottomColor: LINE, borderLeftWidth: 0.6, borderRightWidth: 0.6, borderLeftColor: LINE, borderRightColor: LINE },
  zebra: { backgroundColor: "#fbf9f4" },
  td: { paddingVertical: 4.5, paddingHorizontal: 4, fontSize: 7.8 },
  tdBold: { paddingVertical: 4.5, paddingHorizontal: 4, fontSize: 7.8, fontFamily: "Helvetica-Bold" },
  flagCell: { flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingHorizontal: 4 },
  flag: { width: 15, height: 10, borderWidth: 0.3, borderColor: "#cccccc", marginRight: 4 },
  empty: { fontSize: 8, color: MUTED, padding: 8, borderWidth: 0.6, borderColor: LINE, borderRadius: 6 },

  alert: { flexDirection: "row", borderLeftWidth: 3, borderRadius: 4, backgroundColor: PAPER, paddingVertical: 5, paddingHorizontal: 8, marginBottom: 4 },
  together: { borderWidth: 0.6, borderColor: LINE, borderRadius: 6, padding: 7, marginBottom: 5, flexDirection: "row", alignItems: "center" },

  footer: { position: "absolute", bottom: 22, left: 34, right: 34, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: MUTED },
});

export type FamilyPdfMember = {
  relationship: string;
  profile: Profile;
  trips: Trip[];
  visas: Visa[];
  stays: Stay[];
};

const days = (from: string, to: string | null) =>
  to ? Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000) + 1 : null;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("") || "?";

/** react-pdf shows PNG and JPEG images only. */
const pdfImage = (src: string | null) => (src && /^data:image\/(png|jpe?g);base64,/i.test(src) ? src : null);

function Flag({ code, flags }: { code: string | null; flags: Record<string, string | null> }) {
  const src = code ? flags[code] : null;
  // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt
  return src ? <Image src={src} style={s.flag} /> : null;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle} minPresenceAhead={70}>
        {title}
      </Text>
      {hint && <Text style={s.sectionHint}>{hint}</Text>}
      {children}
    </View>
  );
}

function TripsTable({ trips, flags }: { trips: FamilyTrip[]; flags: Record<string, string | null> }) {
  const W = { member: "19%", country: "22%", dep: "12%", ret: "12%", days: "7%", hotel: "15%", purpose: "13%" };
  return (
    <View>
      <View style={s.thead} fixed>
        <Text style={[s.th, { width: W.member }]}>MEMBER</Text>
        <Text style={[s.th, { width: W.country }]}>COUNTRY / CITY</Text>
        <Text style={[s.th, { width: W.dep }]}>DEPARTURE</Text>
        <Text style={[s.th, { width: W.ret }]}>RETURN</Text>
        <Text style={[s.th, { width: W.days, textAlign: "right" }]}>DAYS</Text>
        <Text style={[s.th, { width: W.hotel }]}>HOTEL</Text>
        <Text style={[s.th, { width: W.purpose }]}>PURPOSE</Text>
      </View>
      {trips.map((t, i) => (
        <View key={t.id} style={[s.row, i % 2 ? s.zebra : {}]} wrap={false}>
          <Text style={[s.td, { width: W.member }]}>
            {t.member}
            {"\n"}
            <Text style={{ color: MUTED, fontSize: 6.8 }}>{t.relationship}</Text>
          </Text>
          <View style={[s.flagCell, { width: W.country }]}>
            <Flag code={t.countryCode} flags={flags} />
            <Text style={{ fontSize: 7.8, flex: 1 }}>
              <Text style={{ fontFamily: "Helvetica-Bold" }}>{countryName(t.countryCode)}</Text>
              {t.city ? ` · ${t.city}` : ""}
            </Text>
          </View>
          <Text style={[s.td, { width: W.dep }]}>{formatShortDate(t.departureDate)}</Text>
          <Text style={[s.td, { width: W.ret }]}>{t.returnDate ? formatShortDate(t.returnDate) : "Still abroad"}</Text>
          <Text style={[s.td, { width: W.days, textAlign: "right" }]}>{days(t.departureDate, t.returnDate) ?? "—"}</Text>
          <Text style={[s.td, { width: W.hotel }]}>{t.stayedAt || "—"}</Text>
          <Text style={[s.td, { width: W.purpose }]}>{t.purpose || "—"}</Text>
        </View>
      ))}
    </View>
  );
}

export function FamilyPdf({
  name,
  members,
  flags,
  generatedOn,
}: {
  name: string;
  members: FamilyPdfMember[];
  flags: Record<string, string | null>;
  generatedOn: string;
}) {
  const records = members.map((m) => ({ member: { fullName: m.profile.fullName, relationship: m.relationship }, profile: m.profile, trips: m.trips, visas: m.visas }));
  const all = familyTrips(records);
  const latest = latestHistory(all);
  const latestTrips = latest ? latest.trips.map((t) => all.find((x) => x.id === t.id)!).filter(Boolean) : [];
  const together = travelledTogether(all);
  const alerts = familyAlerts(records, countryName);
  const visas = members
    .flatMap((m) => m.visas.map((v) => ({ ...v, member: m.profile.fullName, relationship: m.relationship })))
    .sort((a, b) => (b.issueDate ?? "").localeCompare(a.issueDate ?? ""));
  const stays = members
    .flatMap((m) => m.stays.map((st) => ({ ...st, member: m.profile.fullName, relationship: m.relationship })))
    .sort((a, b) => (b.checkIn ?? "").localeCompare(a.checkIn ?? ""));
  const today = new Date().toISOString().slice(0, 10);
  const stats = [
    { label: "MEMBERS", value: members.length },
    { label: "TRIPS", value: all.length },
    { label: "COUNTRIES", value: new Set(all.map((t) => t.countryCode)).size },
    { label: "VALID VISAS", value: visas.filter((v) => visaState(v).tone === "valid").length },
    { label: "HOTELS & STAYS", value: stays.length },
    { label: "ABROAD NOW", value: members.filter((m) => m.trips.some((t) => t.departureDate <= today && (!t.returnDate || t.returnDate >= today))).length },
  ];

  return (
    <Document title={`${name} - family immigration record`} author="Immigration History">
      <Page size="A4" style={s.page}>
        <View style={s.titleRow}>
          <View>
            <Text style={s.eyebrow}>FAMILY TRAVEL RECORD</Text>
            <Text style={s.title}>Family Immigration History</Text>
          </View>
          <Text style={s.generated}>Generated {generatedOn}</Text>
        </View>

        {/* Family card */}
        <View style={s.card} wrap={false}>
          <View style={s.cardHeader}>
            <View>
              <Text style={s.cardEyebrow}>FAMILY TRAVEL CARD</Text>
              <Text style={s.cardTitle}>{name}</Text>
            </View>
            <Text style={s.cardCount}>
              {members.length} {members.length === 1 ? "member" : "members"}
            </Text>
          </View>
          <View style={s.members}>
            {members.map((m) => {
              const p = m.profile;
              const age = ageFrom(p.dateOfBirth);
              const photo = pdfImage(p.photo);
              return (
                <View key={p.id} style={s.member}>
                  <View style={s.photoFrame}>
                    {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
                    {photo ? <Image src={photo} style={s.photo} /> : <Text style={s.initials}>{initials(p.fullName)}</Text>}
                  </View>
                  <View style={s.memberText}>
                    <Text style={s.rel}>{m.relationship.toUpperCase()}</Text>
                    <Text style={s.name}>{p.fullName}</Text>
                    <Text style={s.mono}>{p.passportNumber ?? "No passport no."}</Text>
                    <Text style={s.small}>
                      {[p.nationality, age !== null ? `${age} yrs` : null, p.sex].filter(Boolean).join(" · ") || "—"}
                    </Text>
                    {p.passportExpiryDate && <Text style={s.small}>Passport expires {formatShortDate(p.passportExpiryDate)}</Text>}
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        <View style={s.stats}>
          {stats.map((st) => (
            <View key={st.label} style={s.stat}>
              <Text style={s.statLabel}>{st.label}</Text>
              <Text style={s.statValue}>{st.value}</Text>
            </View>
          ))}
        </View>

        {alerts.length > 0 && (
          <Section title="Passports and visas to check" hint="Passports expiring within 6 months and visas within 60 days.">
            {alerts.map((a, i) => (
              <View key={i} style={[s.alert, { borderLeftColor: a.tone === "expired" ? RED : GOLD }]} wrap={false}>
                <Text style={{ fontSize: 8, flex: 1 }}>
                  <Text style={{ fontFamily: "Helvetica-Bold" }}>
                    {a.member} · {a.what}
                  </Text>
                  {"  "}
                  {a.tone === "expired" ? `Expired ${formatShortDate(a.date)}` : `Expires ${formatShortDate(a.date)} · ${a.daysLeft} days left`}
                </Text>
              </View>
            ))}
          </Section>
        )}

        <Section
          title={latest ? (latest.mode === "12m" ? "Latest Immigration History: the last 12 months" : `Latest Immigration History: ${latest.from.slice(0, 4)}`) : "Latest Immigration History"}
          hint={latest ? `${formatShortDate(latest.from)} – ${formatShortDate(latest.to)} · ${latestTrips.length} ${latestTrips.length === 1 ? "trip" : "trips"} · ${latest.countries} ${latest.countries === 1 ? "country" : "countries"}` : undefined}
        >
          {latestTrips.length ? <TripsTable trips={latestTrips} flags={flags} /> : <Text style={s.empty}>No trips yet.</Text>}
        </Section>

        <Section title="Travelled Together" hint="Two or more members in the same country on the same dates.">
          {together.length ? (
            together.map((g, i) => (
              <View key={i} style={s.together} wrap={false}>
                <Flag code={g.countryCode} flags={flags} />
                <Text style={{ fontSize: 8, flex: 1 }}>
                  <Text style={{ fontFamily: "Helvetica-Bold" }}>{countryName(g.countryCode)}</Text>
                  {g.cities.length ? ` · ${g.cities.join(", ")}` : ""}
                  {"   "}
                  {formatShortDate(g.from)} – {g.to ? formatShortDate(g.to) : "still abroad"}
                  {"\n"}
                  <Text style={{ color: MUTED }}>{g.members.map((m) => `${m.name} (${m.relationship})`).join(", ")}</Text>
                </Text>
              </View>
            ))
          ) : (
            <Text style={s.empty}>No trips together yet.</Text>
          )}
        </Section>

        <Section title="Family Immigration Record" hint="Every member's trips, newest first.">
          {all.length ? <TripsTable trips={all} flags={flags} /> : <Text style={s.empty}>No trips yet.</Text>}
        </Section>

        <Section title="Visa Record" hint="Every member's visas with their status.">
          {visas.length ? (
            <View>
              <View style={s.thead} fixed>
                <Text style={[s.th, { width: "19%" }]}>MEMBER</Text>
                <Text style={[s.th, { width: "20%" }]}>COUNTRY</Text>
                <Text style={[s.th, { width: "17%" }]}>TYPE / NO.</Text>
                <Text style={[s.th, { width: "12%" }]}>ISSUED</Text>
                <Text style={[s.th, { width: "12%" }]}>EXPIRES</Text>
                <Text style={[s.th, { width: "8%" }]}>ENTRIES</Text>
                <Text style={[s.th, { width: "12%" }]}>STATUS</Text>
              </View>
              {visas.map((v, i) => {
                const st = visaState(v);
                return (
                  <View key={v.id} style={[s.row, i % 2 ? s.zebra : {}]} wrap={false}>
                    <Text style={[s.td, { width: "19%" }]}>
                      {v.member}
                      {"\n"}
                      <Text style={{ color: MUTED, fontSize: 6.8 }}>{v.relationship}</Text>
                    </Text>
                    <View style={[s.flagCell, { width: "20%" }]}>
                      <Flag code={v.countryCode} flags={flags} />
                      <Text style={{ fontSize: 7.8, fontFamily: "Helvetica-Bold", flex: 1 }}>{countryName(v.countryCode)}</Text>
                    </View>
                    <Text style={[s.td, { width: "17%" }]}>
                      {visaTypeName(v.countryCode, v.visaType)}
                      {v.visaNumber ? `\n${v.visaNumber}` : ""}
                    </Text>
                    <Text style={[s.td, { width: "12%" }]}>{v.issueDate ? formatShortDate(v.issueDate) : "—"}</Text>
                    <Text style={[s.td, { width: "12%" }]}>{v.expiryDate ? formatShortDate(v.expiryDate) : "—"}</Text>
                    <Text style={[s.td, { width: "8%" }]}>{v.entries || "—"}</Text>
                    <Text style={[s.tdBold, { width: "12%", color: st.tone === "valid" ? "#15803d" : st.tone === "expired" ? RED : MUTED }]}>{st.label}</Text>
                  </View>
                );
              })}
            </View>
          ) : (
            <Text style={s.empty}>No visas yet.</Text>
          )}
        </Section>

        <Section title="Hotels & Stays" hint="Hotels, Airbnb homes and other places from every member's record.">
          {stays.length ? (
            <View>
              <View style={s.thead} fixed>
                <Text style={[s.th, { width: "19%" }]}>MEMBER</Text>
                <Text style={[s.th, { width: "25%" }]}>PLACE</Text>
                <Text style={[s.th, { width: "22%" }]}>CITY / COUNTRY</Text>
                <Text style={[s.th, { width: "12%" }]}>CHECK-IN</Text>
                <Text style={[s.th, { width: "12%" }]}>CHECK-OUT</Text>
                <Text style={[s.th, { width: "10%", textAlign: "right" }]}>NIGHTS</Text>
              </View>
              {stays.map((st, i) => {
                const n = stayNights(st);
                return (
                  <View key={st.id} style={[s.row, i % 2 ? s.zebra : {}]} wrap={false}>
                    <Text style={[s.td, { width: "19%" }]}>
                      {st.member}
                      {"\n"}
                      <Text style={{ color: MUTED, fontSize: 6.8 }}>{st.relationship}</Text>
                    </Text>
                    <Text style={[s.td, { width: "25%" }]}>
                      <Text style={{ fontFamily: "Helvetica-Bold" }}>{st.name}</Text>
                      {"\n"}
                      <Text style={{ color: MUTED, fontSize: 6.8 }}>{st.kind}</Text>
                    </Text>
                    <View style={[s.flagCell, { width: "22%" }]}>
                      <Flag code={st.countryCode} flags={flags} />
                      <Text style={{ fontSize: 7.8, flex: 1 }}>{[st.city, st.countryCode ? countryName(st.countryCode) : null].filter(Boolean).join(", ") || "—"}</Text>
                    </View>
                    <Text style={[s.td, { width: "12%" }]}>{st.checkIn ? formatShortDate(st.checkIn) : "—"}</Text>
                    <Text style={[s.td, { width: "12%" }]}>{st.checkOut ? formatShortDate(st.checkOut) : "—"}</Text>
                    <Text style={[s.td, { width: "10%", textAlign: "right" }]}>{n ?? "—"}</Text>
                  </View>
                );
              })}
            </View>
          ) : (
            <Text style={s.empty}>No hotels or stays yet.</Text>
          )}
        </Section>

        <View style={s.footer} fixed>
          <Text>{name} · Family immigration record · Private &amp; confidential</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
