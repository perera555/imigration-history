// Built-in starting templates for legal documents. They are generic TEMPLATES, not legal advice:
// the platform owner should have them reviewed by a lawyer for Sri Lanka / their market before relying on them.
// A published version in the database always takes precedence over these.

export const LEGAL_KINDS = ["terms", "privacy", "dpa"] as const;
export type LegalKind = (typeof LEGAL_KINDS)[number];

export const LEGAL_TITLES: Record<LegalKind, string> = {
  terms: "Terms of Service",
  privacy: "Privacy Policy",
  dpa: "Data Processing Agreement",
};

export const LEGAL_TEMPLATES: Record<LegalKind, string> = {
  terms: `1. The service
Immigration History lets you keep travel records: passports, visas, trips, stays and boarding passes, and produce reports from them.

2. Your account
Keep your password and two-step sign-in codes private. You are responsible for activity under your account. Tell us at once if you suspect misuse.

3. Your data stays yours
You own the records you enter. We only process them to provide the service. If your licence or subscription ends, your records are kept and stay viewable (read-only); we do not delete them because a payment lapsed.

4. Acceptable use
Only enter data you are allowed to hold. Do not try to access other organisations' data or disrupt the service.

5. Plans and payment
Paid plans renew until cancelled. Payments are handled by our payment provider (Paddle), who acts as merchant of record. Refunds follow the provider's and our refund policy.

6. Availability
We work to keep the service available and backed up, but cannot promise it will never be interrupted.

7. Liability
The service helps you organise records; it does not give immigration or legal advice. Always check official requirements with the relevant authorities.

8. Changes
We may update these terms. Material changes are shown in the app, and you may be asked to accept the new version.`,
  privacy: `1. What we hold
Account details (name, email), and the travel records you enter: personal details, passport and visa information, trips, stays, documents and photos.

2. Why
Only to provide the service to you and your organisation: storing, displaying, reporting, reminders, and keeping backups.

3. Who can see it
Only people in your organisation with the right permissions. Every page and file checks this. We do not sell your data.

4. Processors
Hosting and database (e.g. Vercel, Neon), email (Resend) for reminders and password resets, payments (Paddle), and optional automatic document reading (Anthropic Claude API) when you choose to scan a document.

5. Security
Passwords are hashed, two-step sign-in is available, sign-in attempts are limited, and actions are recorded in an audit log. Backups are verified by restoring them.

6. Keeping and deleting
Records are kept while your organisation uses the service, including when a licence lapses (read-only). You can ask for your data to be exported or deleted.

7. Your rights
You can ask to see, correct, export or delete your personal data. Contact the platform owner.`,
  dpa: `1. Roles
The organisation (customer) is the controller of its travellers' data; the platform is the processor and acts only on the customer's instructions.

2. Confidentiality and access
Only authorised staff of the customer can access its data. Platform staff access data only to provide support or when required by law.

3. Security measures
Tenant isolation on every request, hashed passwords, optional two-step sign-in, rate limits, audit logging, encrypted connections and verified backups.

4. Sub-processors
Hosting, database, email, payments and (optional) document reading providers as listed in the Privacy Policy.

5. Data subject requests
The platform helps the customer answer requests to access, correct, export or delete data.

6. End of service
On request, the customer's data is exported and then deleted. Data is never deleted automatically because a licence lapsed.`,
};
