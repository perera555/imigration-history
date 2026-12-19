// End-to-end test: share links. A record's secret link (/share/<token>) opens the record and every document
// without signing in; file links work only with that record's own token; turning sharing off stops the link.
// Uses an existing local record with documents; its share setting is put back afterwards.
//
//   node --env-file=.env.local tests/share.e2e.mjs        (needs `npm run dev`)
import postgres from "postgres";
import { randomBytes } from "node:crypto";
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const B = process.env.BASE_URL ?? "http://localhost:3000";
const [p] = await sql`select p.id, p.share_token from profiles p
  where exists (select 1 from passport_documents d where d.profile_id = p.id and d.complete)
     or exists (select 1 from boarding_passes b where b.profile_id = p.id)
     or exists (select 1 from stays s where s.profile_id = p.id and s.data is not null) limit 1`;
const [other] = await sql`select id from profiles where id <> ${p.id} limit 1`;
const files = [
  ...(await sql`select id from passport_documents where profile_id=${p.id} and complete limit 1`).map(r=>`/api/passport-documents/${r.id}`),
  ...(await sql`select id, data is not null as f from boarding_passes where profile_id=${p.id} limit 1`).map(r=>`/api/boarding/${r.id}/${r.f?'file':'pdf'}`),
  ...(await sql`select id from stays where profile_id=${p.id} and data is not null limit 1`).map(r=>`/api/stays/${r.id}/file`),
  ...(await sql`select v.id from visas v join visa_documents d on d.visa_id=v.id where v.profile_id=${p.id} limit 1`).map(r=>`/api/visas/${r.id}/document`),
];
const token = randomBytes(32).toString("base64url");
const otherToken = randomBytes(32).toString("base64url");
await sql`update profiles set share_token=${token} where id=${p.id}`;
if (other) await sql`update profiles set share_token=${otherToken} where id=${other.id}`;
const code = async (u) => (await fetch(B + u, { redirect: "manual" })).status;
const res = [];
// A share page that no longer works shows the "link doesn't work" message and none of the record.
const gone = async (name, u) => {
  const html = await (await fetch(B + u)).text();
  res.push(`${/link doesn(&#x27;|')t work any more/.test(html) && !html.includes("Download full PDF") ? "PASS" : "FAIL"} ${name}`);
};
const check = async (name, u, want) => { const c = await code(u); res.push(`${c === want ? "PASS" : "FAIL"} ${name}: ${c} (want ${want})`); };
try {
  const page = await fetch(`${B}/share/${token}`); const html = await page.text();
  res.push(`${page.status===200 && html.includes("Download full PDF") && html.includes("PDFs &amp; documents") ? "PASS":"FAIL"} share page loads with PDF button and documents (${page.status})`);
  res.push(`${/Timeline|Countries visited/i.test(html) ? "PASS":"FAIL"} share page shows timeline / countries visited`);
  await gone("unknown share link shows no record", `/share/${randomBytes(32).toString("base64url")}`);
  await check("full PDF via token", `/api/profiles/${p.id}/pdf?view=1&s=${token}`, 200);
  {
    const r = await fetch(`${B}/api/share/${token}/download`);
    const zip = new Uint8Array(await r.arrayBuffer());
    const sig = zip[0] === 0x50 && zip[1] === 0x4b && zip[2] === 3 && zip[3] === 4;
    const entries = zip.length > 22 ? new DataView(zip.buffer).getUint16(zip.length - 12, true) : 0;
    const want = files.length + 1; // the complete PDF + at least the files tested here
    res.push(`${r.status === 200 && sig && /attachment/.test(r.headers.get("content-disposition") ?? "") && entries >= want ? "PASS" : "FAIL"} download link gives a ZIP with ${entries} files (at least ${want})`);
  }
  await check("download link with unknown token -> 404", `/api/share/${randomBytes(32).toString("base64url")}/download`, 404);
  for (const f of files) {
    await check(`${f} with token`, `${f}?s=${token}`, 200);
    await check(`${f} no sign-in`, f, 401);
    await check(`${f} wrong token`, `${f}?s=${randomBytes(32).toString("base64url")}`, 403);
    if (other) await check(`${f} other record's token`, `${f}?s=${otherToken}`, 403);
  }
  await sql`update profiles set share_token=null where id=${p.id}`;
  await gone("share page after turning off shows no record", `/share/${token}`);
  if (files[0]) await check("file after turning off -> 403", `${files[0]}?s=${token}`, 403);
  await check("download link after turning off -> 404", `/api/share/${token}/download`, 404);
} finally {
  await sql`update profiles set share_token=${p.share_token} where id=${p.id}`;
  if (other) await sql`update profiles set share_token=null where id=${other.id}`;
  await sql.end();
}
const failed = res.filter((r) => r.startsWith("FAIL")).length;
if (failed) process.exitCode = 1;
console.log(`files tested: ${files.length}\n` + res.join("\n"));
