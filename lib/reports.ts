import "server-only";
import { getDb } from "./db";
import { isUuid } from "./data";

export type Expiring = { profileId: string; fullName: string; what: string; date: string };
export type Report = {
  customers: number;
  trips: number;
  visas: number;
  countries: number;
  expiring: Expiring[];
  perMonth: { month: string; trips: number }[];
  topCountries: { countryCode: string; trips: number }[];
};

/** Organisation-wide figures for business reports. Only ever reads the given organisation's records. */
export async function businessReport(organizationId: string, days = 90, branchId?: string): Promise<Report> {
  const sql = await getDb();
  // Optional branch filter ("none" = travellers without a branch).
  const inBranch =
    branchId === "none" ? sql`and p.branch_id is null` : branchId && isUuid(branchId) ? sql`and p.branch_id = ${branchId}` : sql``;
  const [totals] = await sql<{ customers: number; trips: number; visas: number; countries: number }[]>`
    select (select count(*)::int from profiles p where p.organization_id = ${organizationId} ${inBranch}) as customers,
           (select count(*)::int from trips t join profiles p on p.id = t.profile_id where p.organization_id = ${organizationId} ${inBranch}) as trips,
           (select count(*)::int from visas v join profiles p on p.id = v.profile_id where p.organization_id = ${organizationId} ${inBranch}) as visas,
           (select count(distinct t.country_code)::int from trips t join profiles p on p.id = t.profile_id where p.organization_id = ${organizationId} ${inBranch}) as countries`;
  const expiring = await sql<Expiring[]>`
    select * from (
      select p.id as profile_id, p.full_name, 'Passport' as what, to_char(p.passport_expiry_date, 'YYYY-MM-DD') as date
        from profiles p
       where p.organization_id = ${organizationId} ${inBranch}
         and p.passport_expiry_date between current_date and current_date + ${days}::int
      union all
      select p.id, p.full_name, 'Visa ' || v.country_code || coalesce(' ' || nullif(v.visa_type, ''), ''), to_char(v.expiry_date, 'YYYY-MM-DD')
        from visas v join profiles p on p.id = v.profile_id
       where p.organization_id = ${organizationId} ${inBranch}
         and v.expiry_date between current_date and current_date + ${days}::int
    ) x order by date limit 100`;
  const perMonth = await sql<{ month: string; trips: number }[]>`
    select to_char(m, 'YYYY-MM') as month,
           (select count(*)::int from trips t join profiles p on p.id = t.profile_id
             where p.organization_id = ${organizationId} ${inBranch}
               and t.departure_date >= m and t.departure_date < m + interval '1 month') as trips
      from generate_series(date_trunc('month', current_date) - interval '11 months', date_trunc('month', current_date), interval '1 month') m
     order by m`;
  const topCountries = await sql<{ countryCode: string; trips: number }[]>`
    select t.country_code, count(*)::int as trips
      from trips t join profiles p on p.id = t.profile_id
     where p.organization_id = ${organizationId} ${inBranch}
     group by t.country_code order by trips desc, t.country_code limit 10`;
  return { ...totals, expiring, perMonth, topCountries };
}
