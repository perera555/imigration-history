# Development status — commercial transformation

Branch: `commercial` (local only; NOT pushed — pushing to `main` deploys the live site).
Started: 2026-12-09.

## Decisions (owner-approved, 2026-12-09)
- **Prisma for new parts.** Prisma Migrate owns every schema change from now on (existing tables are baselined,
  nothing dropped). New modules (organisations, licences, subscriptions, audit, legal) use Prisma Client.
  Existing working queries (postgres-js) stay as they are. `lib/schema.mjs` is frozen: no new statements.
- **Local branch only.** Nothing is pushed or deployed until the owner approves, after a production backup.
- **Payments: Paddle** (merchant of record). No credentials yet → integration built but inactive.

## Rules carried over (must keep)
- Never commit `.env*` (only `.env.example`, placeholders only). Its working copy currently holds a real
  `SESSION_SECRET` typed by the owner: never commit that line (clear it first).
- No personal data in the public repo (grep before every commit).
- Production DB: read-only, and only with the owner's permission. Backup before any production migration.
- Deploy via `git push` only (no `vercel --prod`).
- Only admins delete trips/profiles. Existing admin sign-in must not change.

## Phase checklist
- [x] 0. Backups: local DB full backup, verified by test restore (`scripts/db-backup.mjs`,
      `scripts/db-restore.mjs`); git bundle of all history. Stored outside the repo in
      `private-files/Database backups/` inside the project (git-ignored; override with `BACKUP_DIR`).
- [x] 1. Prisma 7.10.1 + ESLint; migrations `0_baseline` (existing schema) and `1_commercial_platform`
      (transactional). `npm run db:migrate` = backup → baseline existing DB → `prisma migrate deploy`.
      Applied to the LOCAL database only; existing rows verified unchanged.
- [x] 2. Organisations: existing data → "My Family" organisation (`00000000-0000-4000-8000-000000000001`),
      first admin = owner + super-admin, complimentary non-expiring Enterprise licence. 5 plans seeded.
      Sign-up: unchanged by default; `SIGNUP_MODE=own-organization` gives each sign-up its own organisation.
- [x] 3. Tenant isolation: `lib/session.ts` (`canAccessProfile` async + organisation check,
      `requireAdminForProfile`, `requireOrgAdmin`, `requireSuperAdmin`, `hasPermission`); deletes, import,
      account management, profile lists, `/records` (now sign-in only, was public), whole-database backup /
      restore points (super-admin only). Tests: `npm test` (6 unit), `node --env-file=.env.local
      tests/isolation.e2e.mjs` (19 checks, needs `npm run dev`) — all pass.
- [x] 4. Licensing: engine (`lib/licence-core.ts`, `lib/licensing.ts`), actions (`lib/licence-actions.ts`),
      super-admin dashboard `/platform` (organisations: create / suspend / resume; licences: create key shown
      once, list; plans) and `/platform/licences/[id]` (renew, suspend, resume, cancel, transfer, devices,
      history); organisation page `/admin/licence` (plan, usage vs limits, enter key, devices);
      `POST /api/licence/check` + `components/LicenceCheck.tsx` (device registration, blocking notice when no
      free place); limits on adding profiles and accounts; read-only when a licence lapses.
      Test: `tests/licensing.e2e.mjs` (20 browser checks, PUPPETEER / BROWSER env vars) — all pass.
      Device limit is enforced in the app UI + API (commercial control, not a security boundary).
- [x] 5. Paddle (code complete, INACTIVE until credentials): `lib/paddle-core.ts` (signature check with 5-min
      replay window, event mapping), `lib/paddle.ts` (API client, idempotent event processing),
      `/api/paddle/webhook`, `lib/billing-actions.ts` (cancel at period end, customer portal, refunds,
      plan prices + Paddle price ids), `/pricing` (monthly / yearly, Paddle.js checkout), `/admin/billing`
      (subscription, invoices, PDF via `/api/billing/invoice/[id]`), Platform: plans & payments with refunds.
      Licence follows the subscription (active → period end +1 day, past due +7 days grace, paused →
      suspended, canceled → cancelled = read-only, data kept). Tests: `tests/paddle-core.test.ts` (5 unit),
      `tests/paddle-webhook.e2e.mjs` (17 checks; local app started with a TEST webhook secret) — all pass.
- [x] 6. Security: migration `2_security` (totp_backup_codes, session_version). Login rate limits (30/IP,
      10/email per 15 min, `lib/rate-limit.ts`), lockout 15 min after 5 wrong passwords, two-step sign-in
      (`lib/totp.ts` RFC 6238, secret encrypted with `lib/secret-box.ts` AES-256-GCM, 10 hashed backup codes,
      `/login/verify`, `/account/security`), sign out everywhere + password change ends other sessions,
      audit log (`lib/audit.ts`, viewer `/admin/audit`, super-admin can view all organisations), security
      headers in next.config.ts. Tests: `tests/totp.test.ts` (RFC vectors), `tests/security.e2e.mjs`
      (16 browser checks) — all pass. Optional env: ENCRYPTION_KEY (else derived from SESSION_SECRET).
- [ ] 7. Business edition: employees, permissions, customer management, customer portal, branding.
- [x] 8. Enterprise: branches, central reporting, API keys.
- [x] 9. Travel features: passport expiry tracking, world map, timeline, statistics.
- [x] 10. AI document processing improvements (verification before save).
- [x] 11. Notifications (Resend) + English / Sinhala.
- [x] 12. Legal templates + versioning + acceptance tracking.
- [x] 13. UI: dark mode, dashboards per role.
- [x] 14. PWA: install guide, device management, cache management.
- [x] 15. Backup/restore: tenant exports, verification in the app.
- [x] 16. Documentation set.

## External requirements (owner action needed)
- Paddle: account (sandbox first), then set in Vercel: PADDLE_ENV (sandbox|production), PADDLE_API_KEY,
  PADDLE_WEBHOOK_SECRET, NEXT_PUBLIC_PADDLE_CLIENT_TOKEN; create products/prices in Paddle and paste the
  price ids on /platform; notification destination URL = <APP_URL>/api/paddle/webhook with events
  subscription.*, transaction.completed, adjustment.created, adjustment.updated.
- Resend: verified sending domain (`EMAIL_FROM`) for account / expiry emails.
- Custom domain (owner is setting it up in Vercel + Cloudflare; then set APP_URL).
- Legal templates need review by a lawyer before commercial release.

## Not yet done / known items
- Prisma `migrate diff` shows a cosmetic difference on organization_id defaults (uuid literal) — the
  database defaults are correct; ignore. Local-only `visas.accommodation*` columns are kept on purpose.
- Test helpers: puppeteer-core lives outside the repo (scratchpad); pass PUPPETEER=<path to
  puppeteer-core.js> and BROWSER=<msedge.exe>. Paddle webhook e2e needs the app started with a TEST
  PADDLE_WEBHOOK_SECRET (env var only, never in a file).
- Production database NOT migrated; nothing pushed. Before deploying: owner approval → production backup
  (`npm run db:backup` with the production URL, read-only) → `npm run db:migrate` → push.
- Vercel build now runs `prisma generate && next build` (postinstall too).
- ESLint: 14 warnings in existing forms (React Compiler advice: setState in effects, refs in render).
- `@serwist/next` is in package.json (added by the owner) but not used; the app uses its own public/sw.js.
- `/profiles/<id>` public View-card link still works for anyone with the link (share feature); add a
  per-profile sharing switch later.

## Phase 7a (done): employees + settings & branding
- Employees: "Employee" kind on /admin/admins with permission checkboxes; permissions enforced in
  session checks (customers.read / customers.write / documents.read) for pages, actions, files and PDFs.
- /admin/settings (settings.manage): organisation name, display name, colour, logo (PNG/JPG/WEBP/SVG,
  max 200 KB, scripted SVG refused); badge on the admin panel. Password change moved to /account/security.
- Verified: tsc, lint (0 errors), 15 unit tests, isolation e2e, new tests/settings.e2e.mjs (12 checks), build.

## Phase 7b (done): business reports
- /admin/reports (reports.read): totals, passports/visas expiring in 90 days, trips per month (12 months),
  top countries; organisation-scoped. Verified: tests/reports.e2e.mjs (12 checks), lint, build.

## Phase 8a (done): branches
- /admin/branches (settings.manage): add/remove branches within the plan's branch limit (Starter 1,
  Professional 3, Enterprise unlimited; the plan limit decides, since only Enterprise lists the "branches"
  feature), assign staff to a branch, staff/customer counts. Verified: tests/branches.e2e.mjs (11 checks).
- BUG FIXED: the Prisma pg adapter dropped the zone offset on timestamptz reads, shifting dates by the
  database's TimeZone (local DB is Asia/Colombo: +5h30). lib/prisma.ts now runs sessions in UTC. Neon
  runs in UTC so production was not affected. Licence dates written by Prisma locally before this fix
  may be 5h30 off (local test data only). Re-verified licensing, security, isolation, settings, reports.

## Next task (small phases, push after each)
- 8b (done): traveller records assigned to a branch from the admin list (customers.write), list filter
  by branch / "No branch". Verified: branches.e2e.mjs (14 checks), isolation, lint, build.
- 8b2 (done): /admin/reports filter by branch / "No branch". Verified: reports.e2e.mjs (16 checks), build.
- 8c (done): /admin/api-keys (Enterprise "api" feature, settings.manage): keys shown once, sha256 stored,
  scopes customers.read / reports.read, revoke, last used. GET /api/v1/travellers (Bearer ihk_…): own
  organisation only, summary fields (no passport numbers/photos). Verified: tests/api-keys.e2e.mjs (14).
- 9 (done): Travel insights on the traveller page: passport/visa expiry alerts (6-month window), timeline by
  year with flags, countries visited with counts. lib/insights.ts + unit tests; tests/insights.e2e.mjs (4).
- 10 (done): scan review already existed (form filled for checking before save); added rule checks
  (lib/scan-checks.ts: bad/future dates, return before departure, before birth, duplicates, overlaps,
  passport expiry before issue, odd passport numbers) shown with the AI's own notes. Unit tests.
- 11 (done): expiry reminder emails at 90/30/7/0 days to owners/admins, English or Sinhala (Settings →
  Email language), each step sent once (audit log), nothing marked when sending fails. Daily Vercel cron
  /api/cron/expiry-reminders (CRON_SECRET). Returns 503 and sends nothing until RESEND_API_KEY is set
  (NOT active yet). Verified with a fake sender: tests/notifications.e2e.mts (6) + unit tests.
  tests/ts-resolve.mjs lets node load app modules in tests.
- 12 (done): /legal/terms, /legal/privacy, /legal/dpa (generic TEMPLATES — owner should get them
  reviewed by a lawyer before publishing); /platform/legal publishes new versions (old ones kept, optional
  "must accept"); admins see an accept banner; acceptances stored with version + IP. Footer links.
  Verified: tests/legal.e2e.mjs (7).
- 13 (done): dark mode — colour tokens + switch in the header (device / light / dark, remembered, applied before
  paint). Verified: tests/theme.e2e.mjs (5). Role dashboards: the admin panel already adapts per role
  (owner/admin links, employee permissions, reports/branches/settings by permission; customers use /account).
- 14 (done): /install guide (Android, iPhone, Windows/Mac) + "This device": count of records saved offline and a
  button to remove them; signing out removes them automatically (shared devices). FIXED privacy gap: offline
  copies of record pages/PDFs used to stay on the device after sign-out. Verified on a production build:
  tests/device-data.e2e.mjs.
- 15 (done): Settings → Your data: download all of the organisation's records and documents (one file, no
  accounts/passwords, no other organisation; header lists table counts) and "Check a backup file" (complete /
  incomplete / damaged, nothing restored). Verified: tests/org-export.e2e.mjs (10). Documents stay readable and
  are never deleted when a licence expires: tests/readonly-docs.e2e.mjs (7).
- 16 (done): README rewritten; docs/OWNER-GUIDE.md, docs/OPERATIONS.md, docs/SECURITY.md, docs/API.md.

- Share links (done): migration `3_share_links` (profiles.share_token, unique, NULL = off). Account page → "Share my
  record": create / copy / make new / turn off; three links: Download (ZIP of the complete PDF + every document,
  lib/zip.ts), Page (/share/<token>: card, insights, history, visas, all documents) and PDF (complete record PDF).
  File routes accept ?s=<token> for files of that record only (lib/share.ts filesAccessDenied). Applied to the LOCAL
  database only. Verified: tests/share.e2e.mjs (21 checks), isolation e2e (19), ZIP checked with Python zipfile.

- Backup check fixed (done): the scratch database is now built from the Prisma migrations (was the frozen
  lib/schema.mjs, so every check failed once Prisma tables existed). Restores write only the backup's own
  columns (new columns get their defaults) and keep the migrations' starter rows unless the backup has those
  tables, so a pre-Prisma production backup restores like a migrated database. Dump + checksums run in one
  read-only snapshot (no false failures from rows written meanwhile). Also fixed: the restore could drop the
  backup's first line (opened before reading started). Verified: local backup x3, db:migrate, restore into a new
  database, and a pre-Prisma database backed up, checked and restored.

- Production migrated 2026-12-19 (owner-approved): backup taken read-only and checked by restoring it locally
  (30 tables, counts match), then `prisma migrate deploy` applied 3_share_links. Deployed d89b56d before the
  migration, so the live site briefly failed on the missing share_token column. Lesson: migrate first, then push.
  Note: `next start` locally loads .env.production.local (production database); use the dev server for local tests.
- Restore re-creates tables the app's schema doesn't make (production has Neon's sample table playing_with_neon).
- PDF building moved to lib/pdf/render.tsx (record PDF + single boarding pass), used by both PDF routes and the
  share ZIP, which no longer imports other route modules.

## Follow-ups (not done)
- Rate limits on sign-up and password-reset requests (sign-in and two-step codes are limited).
- Customer invite by email (needs RESEND_API_KEY); reminders are built but inactive until it is set.
- Legal templates must be reviewed by a lawyer, then published from Platform → Legal documents.
- Production: nothing deployed. Needs owner approval → production backup → db:migrate → push to main.
- 7c (done): organisation name/logo/colour on the immigration PDF (header + footer); family PDF unchanged.
  Verified by generating both PDFs and extracting their text. 7d: customer invite by email (needs Resend, phase 11).
- Then phases 8-16 as listed.
