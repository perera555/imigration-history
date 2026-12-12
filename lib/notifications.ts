import "server-only";
import { getDb } from "./db";
import { sendEmail } from "./email";
import { documentLabel, localeOf, reminderEmail, reminderStep, type ReminderItem } from "./notify-text";

type Row = { organizationId: string; orgName: string; settings: Record<string, unknown>; kind: "passport" | "visa"; id: string; traveller: string; country: string | null; date: string; daysLeft: number };

/**
 * Emails each organisation's owners and admins about passports / visas expiring in 90, 30, 7 or 0 days.
 * Each document is reminded once per step (remembered in the audit log), so running it daily is safe.
 * Returns { configured: false } and sends nothing when email (RESEND_API_KEY) is not set up.
 */
export async function sendExpiryReminders() {
  if (!process.env.RESEND_API_KEY) return { configured: false as const, sent: 0, emails: 0 };
  const sql = await getDb();
  const rows = await sql<Row[]>`
    select o.id as organization_id, o.name as org_name, o.settings, 'passport' as kind, p.id, p.full_name as traveller, null as country,
           to_char(p.passport_expiry_date, 'YYYY-MM-DD') as date, (p.passport_expiry_date - current_date)::int as days_left
      from profiles p join organizations o on o.id = p.organization_id
     where o.status = 'active' and p.passport_expiry_date between current_date and current_date + 90
    union all
    select o.id, o.name, o.settings, 'visa', v.id, p.full_name, v.country_code,
           to_char(v.expiry_date, 'YYYY-MM-DD'), (v.expiry_date - current_date)::int
      from visas v join profiles p on p.id = v.profile_id join organizations o on o.id = p.organization_id
     where o.status = 'active' and v.expiry_date between current_date and current_date + 90`;

  const due = rows.map((r) => ({ ...r, step: reminderStep(r.daysLeft) })).filter((r) => r.step !== null);
  if (!due.length) return { configured: true as const, sent: 0, emails: 0 };
  const keys = due.map((r) => `${r.kind}:${r.id}:${r.date}:${r.step}`);
  const done = new Set(
    (await sql<{ targetId: string }[]>`select target_id from audit_logs where action = 'notify.expiry' and target_id in ${sql(keys)}`).map((r) => r.targetId),
  );

  let sent = 0;
  let emails = 0;
  const byOrg = Map.groupBy(due.filter((r, i) => !done.has(keys[i])), (r) => r.organizationId);
  for (const [orgId, items] of byOrg) {
    const locale = localeOf(items[0].settings?.locale);
    const list: ReminderItem[] = items
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .map((r) => ({ traveller: r.traveller, document: documentLabel(locale, r.kind, r.country ?? undefined), date: r.date, daysLeft: r.daysLeft }));
    const { subject, html } = reminderEmail(locale, items[0].orgName, list);
    const recipients = await sql<{ email: string }[]>`
      select email from admins where organization_id = ${orgId} and role = 'admin' and org_role in ('owner', 'admin')`;
    let ok = false;
    for (const r of recipients) {
      if (await sendEmail(r.email, subject, html)) {
        ok = true;
        emails++;
      }
    }
    if (!ok) continue; // not marked: tried again next run
    for (const r of items) {
      await sql`insert into audit_logs (organization_id, actor_email, action, target_type, target_id, detail)
                values (${orgId}, 'system', 'notify.expiry', ${r.kind}, ${`${r.kind}:${r.id}:${r.date}:${r.step}`}, ${sql.json({ daysLeft: r.daysLeft })})`;
      sent++;
    }
  }
  return { configured: true as const, sent, emails };
}
