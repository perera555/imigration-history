// End-to-end tenant isolation test against a running app (default http://localhost:3000).
// Creates a throwaway organisation "B" (admin, customer, profile), signs in by issuing session
// cookies, and checks that B can never see the original organisation's ("A") data — and that A's
// owner still sees everything as before. Everything it creates is removed at the end.
// Never prints personal data: only pass / fail lines.
//
//   node --env-file=.env.local tests/isolation.e2e.mjs [baseUrl]
import postgres from "postgres";
import { SignJWT } from "jose";

const BASE = process.argv[2] ?? process.env.BASE_URL ?? "http://localhost:3000";
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice() {} });
const secret = new TextEncoder().encode(process.env.SESSION_SECRET);
const cookieFor = async (id, email) =>
  `ih_session=${await new SignJWT({ email }).setProtectedHeader({ alg: "HS256" }).setSubject(id).setIssuedAt().setExpirationTime("10m").sign(secret)}`;

let failures = 0;
const check = (ok, name) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failures++;
};
async function get(path, cookie) {
  const res = await fetch(BASE + path, { headers: { cookie }, redirect: "manual" });
  const body = res.status === 200 && !(res.headers.get("content-type") ?? "").match(/pdf|octet|image/) ? await res.text() : "";
  res.body?.cancel?.().catch(() => {});
  return { status: res.status, body, location: res.headers.get("location") ?? "" };
}
// A page answered "no": an HTTP redirect / 403 / 404, or a streamed redirect (cacheComponents pages).
const denied = (r) => r.status >= 300 || /NEXT_REDIRECT|NEXT_HTTP_ERROR_FALLBACK/.test(r.body);

const tag = `iso-${Date.now()}`;
const created = { org: null, accounts: [], profiles: [] };
try {
  // ---- organisation A = the original one: its owner, a profile and a visa document
  const [ownerA] = await sql`select id, email from admins where org_role = 'owner' and organization_id = '00000000-0000-4000-8000-000000000001' limit 1`;
  const [profileA] = await sql`select id, full_name from profiles where organization_id = '00000000-0000-4000-8000-000000000001' limit 1`;
  const [docA] = await sql`select d.visa_id from visa_documents d join visas v on v.id = d.visa_id where v.profile_id = ${profileA.id} limit 1`;
  if (!ownerA || !profileA) throw new Error("Organisation A needs an owner and a profile.");

  // ---- organisation B (throwaway)
  const [orgB] = await sql`insert into organizations (name, slug, kind) values (${"Test Org " + tag}, ${tag}, 'business') returning id`;
  created.org = orgB.id;
  const [profileB] = await sql`insert into profiles (full_name, organization_id) values (${"Traveller " + tag}, ${orgB.id}) returning id`;
  const [profileB2] = await sql`insert into profiles (full_name, organization_id) values (${"Other " + tag}, ${orgB.id}) returning id`;
  created.profiles.push(profileB.id, profileB2.id);
  const [adminB] = await sql`insert into admins (email, name, password_hash, role, organization_id, org_role)
    values (${`test-admin-${tag}@example.com`}, 'B admin', 'x', 'admin', ${orgB.id}, 'owner') returning id, email`;
  const [userB] = await sql`insert into admins (email, name, password_hash, role, profile_id, organization_id, org_role)
    values (${`test-user-${tag}@example.com`}, 'B user', 'x', 'user', ${profileB.id}, ${orgB.id}, 'customer') returning id, email`;
  created.accounts.push(adminB.id, userB.id);

  const cA = await cookieFor(ownerA.id, ownerA.email);
  const cB = await cookieFor(adminB.id, adminB.email);
  const cU = await cookieFor(userB.id, userB.email);

  // ---- B admin can't reach A
  check(denied(await get(`/admin/profiles/${profileA.id}`, cB)), "B admin: A's profile page is refused");
  check(denied(await get(`/admin/profiles/${profileA.id}/update`, cB)), "B admin: A's update page is refused");
  check(denied(await get(`/admin/profiles/${profileA.id}/visas`, cB)), "B admin: A's visas page is refused");
  check((await get(`/api/profiles/${profileA.id}/passport-pdf`, cB)).status === 403, "B admin: A's passport PDF is 403");
  check((await get(`/api/profiles/${profileA.id}/hotels`, cB)).status === 403, "B admin: A's hotels API is 403");
  if (docA) check((await get(`/api/visas/${docA.visa_id}/document`, cB)).status === 403, "B admin: A's visa document is 403");
  check((await get(`/api/admin/backup`, cB)).status === 403, "B admin: whole-database backup is 403");
  const adminPageB = await get(`/admin`, cB);
  check(adminPageB.status === 200 && adminPageB.body.includes(profileB.id) && !adminPageB.body.includes(profileA.id), "B admin: admin panel lists only B's travellers");
  const recordsB = await get(`/records`, cB);
  check(recordsB.status === 200 && !recordsB.body.includes(profileA.id), "B admin: /records hides A's travellers");
  const accountsB = await get(`/admin/admins`, cB);
  check(accountsB.status === 200 && !accountsB.body.includes(ownerA.email), "B admin: accounts page hides A's accounts");
  check(!(await get(`/admin/profiles/${profileB.id}`, cB)).body.match(/NEXT_REDIRECT/), "B admin: own traveller opens");

  // ---- B customer: own record only
  check(denied(await get(`/admin/profiles/${profileB2.id}`, cU)), "B user: another B traveller is refused");
  check(denied(await get(`/admin/profiles/${profileA.id}`, cU)), "B user: A's traveller is refused");
  const recordsU = await get(`/records`, cU);
  check(recordsU.status === 200 && !recordsU.body.includes(profileB2.id) && !recordsU.body.includes(profileA.id), "B user: /records shows only their own record");

  // ---- signed out: /records needs sign-in
  check(denied(await get(`/records`, "")), "Signed out: /records is refused");

  // ---- A's owner: unchanged
  const pageA = await get(`/admin/profiles/${profileA.id}`, cA);
  check(pageA.status === 200 && !/NEXT_REDIRECT/.test(pageA.body), "A owner: own traveller opens as before");
  check(!(await get(`/admin`, cA)).body.includes(profileB.id), "A owner: doesn't see B's travellers");
  check(denied(await get(`/admin/profiles/${profileB.id}`, cA)), "A owner: B's traveller is refused");
  const backupA = await fetch(`${BASE}/api/admin/backup`, { headers: { cookie: cA } });
  check(backupA.status === 200, "A owner (super-admin): whole-database backup still works");
  await backupA.body?.cancel();
} catch (error) {
  failures++;
  console.log("FAIL  test set-up:", error.message);
} finally {
  if (created.accounts.length) await sql`delete from admins where id in ${sql(created.accounts)}`;
  if (created.profiles.length) await sql`delete from profiles where id in ${sql(created.profiles)}`;
  if (created.org) {
    await sql`delete from audit_logs where organization_id = ${created.org}`;
    await sql`delete from organizations where id = ${created.org}`;
  }
  await sql.end();
}
console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll isolation checks passed.");
process.exit(failures ? 1 : 0);
