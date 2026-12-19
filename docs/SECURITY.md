# Security

## How data is protected

- **Tenant isolation**: every page, action, file and API request checks the signed-in account's organisation;
  employees are also checked against their permissions. Tested by `tests/isolation.e2e.mjs`.
- **Sign-in**: passwords hashed with scrypt; optional two-step sign-in (authenticator app, hashed backup codes,
  secret encrypted with AES-256-GCM); lockout after 5 failed attempts for 15 minutes; rate limits on sign-in and
  two-step codes; "sign out everywhere" invalidates all sessions. (Sign-up and password-reset requests are not
  rate-limited yet — planned.)
- **Documents**: served only to signed-in people with access, with `private, no-store` headers. Records saved for
  offline use are removed from the device on sign-out.
- **Share links**: off by default. A customer (or an admin) can create a secret link (random 32-byte token) that
  opens that one record and all its documents without signing in, including a ZIP download of everything. File
  links accept the token only for files of the same record. Turning sharing off or making a new link stops the old
  link at once; creating, replacing and stopping links is in the audit log.
- **Licences**: only a hash of each licence key and API key is stored; keys are shown once.
- **Payments**: Paddle webhooks are verified (HMAC signature, 5-minute window) and processed once.
- **Audit log**: sign-ins, changes, exports, key and billing actions are recorded per organisation.
- **Headers**: content-type sniffing off, framing blocked, strict referrer policy, HSTS.
- **Never deleted**: a lapsed licence makes an organisation read-only; data is kept and downloadable.

## Before going live

- [ ] Strong `SESSION_SECRET` and `ENCRYPTION_KEY`, set only in Vercel (not in any committed file).
- [ ] `CRON_SECRET` set, and `RESEND_API_KEY` if reminders are wanted.
- [ ] Production database backed up and the backup verified (see OPERATIONS).
- [ ] Owner account uses two-step sign-in.
- [ ] Legal pages reviewed by a lawyer and published from **Platform → Legal documents**.
- [ ] Paddle in `production` mode only after a sandbox test purchase and refund.

## Reporting a problem

Contact the platform owner. Do not post personal data in issues.
