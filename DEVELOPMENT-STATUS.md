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
      `../imigration-history-backups/`.
- [ ] 1. Prisma + ESLint set-up; baseline migration of the existing schema.
- [ ] 2. Organisations (tenants), branches, accounts per organisation; existing data → default organisation.
- [ ] 3. Tenant isolation in every access check + automated isolation tests.
- [ ] 4. Licensing: plans, keys, activation, verification, devices, limits, history; super-admin dashboard.
- [ ] 5. Subscriptions & payments (Paddle): checkout, webhooks (verified signatures), invoices, refunds.
- [ ] 6. Security: 2FA (TOTP), rate limiting, lockout, audit log, session list.
- [ ] 7. Business edition: employees, permissions, customer management, customer portal, branding.
- [ ] 8. Enterprise: branches, central reporting, API keys.
- [ ] 9. Travel features: passport expiry tracking, world map, timeline, statistics.
- [ ] 10. AI document processing improvements (verification before save).
- [ ] 11. Notifications (Resend) + English / Sinhala.
- [ ] 12. Legal templates + versioning + acceptance tracking.
- [ ] 13. UI: dark mode, dashboards per role.
- [ ] 14. PWA: install guide, device management, cache management.
- [ ] 15. Backup/restore: tenant exports, verification in the app.
- [ ] 16. Documentation set.

## External requirements (owner action needed)
- Paddle account + API key, client token, webhook secret, price IDs.
- Resend: verified sending domain (`EMAIL_FROM`) for account / expiry emails.
- Custom domain (owner is setting it up in Vercel + Cloudflare; then set APP_URL).
- Legal templates need review by a lawyer before commercial release.

## Next task
Phase 1 (in progress).
