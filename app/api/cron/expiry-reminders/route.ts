import { sendExpiryReminders } from "@/lib/notifications";

/** Daily passport / visa expiry reminders by email (Vercel Cron, see vercel.json). */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  const result = await sendExpiryReminders();
  if (!result.configured) return Response.json({ ok: false, error: "Email is not set up (RESEND_API_KEY missing). Nothing was sent." }, { status: 503 });
  return Response.json({ ok: true, ...result });
}
