# Operations

For whoever deploys and looks after the service.

## Environment variables

Set in `.env.local` (local) and in Vercel → Settings → Environment Variables (production). Never commit them.

| Variable | Needed | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `SESSION_SECRET` | yes | 32+ random characters; signs sign-in sessions. Changing it signs everyone out |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | first run | First admin account, created only when none exists |
| `APP_URL` | yes in production | Public address, used in emails |
| `ENCRYPTION_KEY` | recommended | Encrypts two-step sign-in secrets (otherwise derived from `SESSION_SECRET`) |
| `CRON_SECRET` | for scheduled jobs | Vercel sends it to the daily jobs |
| `ANTHROPIC_API_KEY` | optional | Document scanning |
| `RESEND_API_KEY`, `EMAIL_FROM` | optional | Password-reset and expiry-reminder emails. Without it, no email is sent (reminders return 503) |
| `PADDLE_ENV`, `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` | optional | Payments. Billing stays inactive until set |
| `SIGNUP_MODE` | optional | `own-organization`: new sign-ups get their own organisation |
| `BACKUP_DIR` | optional, local | Where `npm run db:backup` saves files (default `private-files/Database backups`, git-ignored) |

## Deploying

Pushing to the production branch deploys on Vercel. Before deploying database changes:

1. Back up production: `npm run db:backup` with the production `DATABASE_URL` (read-only; the backup is verified by
   restoring it into a scratch database).
2. Apply migrations: `npm run db:migrate` (takes another verified backup, then runs the Prisma migrations).
3. Push, then open the site and sign in.

Migrations are additive and run in a transaction; they never delete data.

## Backups and restore

- `npm run db:backup` — full, lossless backup (`.jsonl.gz`), verified automatically.
- `npm run db:restore` — restores into an **empty** database only (refuses to overwrite).
- In the app: **Backup & recovery** (platform owner) has daily automatic restore points and per-record undo;
  every organisation can download its own data from **Settings → Your data** and check a file there.

## Scheduled jobs (vercel.json)

| Path | When | Does |
|---|---|---|
| `/api/cron/restore-point` | daily 20:30 UTC | Saves a full restore point |
| `/api/cron/expiry-reminders` | daily 03:00 UTC | Emails passport / visa expiry reminders (needs Resend) |

## Health checks

`/api/version` shows the running version. The test suite: `npm test`, `npx tsc --noEmit`, `npm run lint`,
`npm run build`, plus the browser tests in `tests/`.
