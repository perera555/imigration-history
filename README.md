# Immigration History

Keep travellers' **travel identity cards** and **previous immigration history** — passports, visas, trips, stays
and boarding passes — and download them as polished PDFs. Runs for one family or as a multi-organisation
service (Individual, Business and Enterprise editions).

## What it does

- **Traveller records**: travel card, full history by country with flags, visas, stays, boarding passes, passport
  scans; travel insights (expiry alerts, timeline, countries visited); PDF downloads with the organisation's logo.
- **Document scanning**: upload a PDF/photo; it is read automatically (Claude API), checked for common mistakes and
  shown for review **before** anything is saved.
- **Organisations**: owners, admins, employees (with permissions) and customers; branches; reports; branding;
  email language (English / සිංහල); API keys (Enterprise).
- **Licensing and billing**: plans, licence keys, device limits; Paddle subscriptions, invoices and refunds.
  When a licence ends the organisation becomes **read-only — records are never deleted**.
- **Security**: two-step sign-in, lockout, rate limits, audit log, tenant isolation on every request.
- **App**: installable (PWA), works offline for records already opened, dark mode, legal pages with versioning.

## Documentation

| Read this | For |
|---|---|
| [docs/CUSTOMER-GUIDE.md](docs/CUSTOMER-GUIDE.md) | Customers: every page, step by step (the app footer's **Help** link opens the hosted copy) |
| [docs/OWNER-GUIDE.md](docs/OWNER-GUIDE.md) | Running an organisation: staff, permissions, branches, reports, settings, data export |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Deploying, environment variables, database migrations, backups and restore, scheduled jobs |
| [docs/SECURITY.md](docs/SECURITY.md) | How data is protected, and what to check before going live |
| [docs/API.md](docs/API.md) | The read-only REST API for Enterprise organisations |
| [DEVELOPMENT-STATUS.md](DEVELOPMENT-STATUS.md) | What has been built and tested, phase by phase |

## Run locally

```bash
npm install
cp .env.example .env.local   # then fill in the values (never commit .env files)
npm run dev                  # starts a local database (port 5433) and the app on http://localhost:3000
```

The first admin is created from `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Before changing the database schema run
`npm run db:migrate` (it takes and verifies a backup first).

## Checks

```bash
npm run lint
npm test                     # unit tests
npx tsc --noEmit
npm run build
```

Browser end-to-end tests live in `tests/*.e2e.mjs` (each file's header says how to run it against a running app).

## Tech

Next.js 16 (App Router, Cache Components), PostgreSQL (`postgres` + Prisma 7 for the commercial modules),
Tailwind CSS 4, `@react-pdf/renderer`, `jose` sessions, Claude API, Resend, Paddle.
