import { getSession } from "@/lib/session";
import { checkDevice } from "@/lib/licensing";

/**
 * POST {deviceId, deviceName, platform}: registers this browser / installed app on the organisation's
 * licence (or refreshes it) and says whether it may be used. Signed-in accounts only; the answer is
 * decided on the server from the database.
 */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  let body: { deviceId?: unknown; deviceName?: unknown; platform?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Bad request." }, { status: 400 });
  }
  const result = await checkDevice(session, {
    deviceId: String(body.deviceId ?? ""),
    deviceName: String(body.deviceName ?? ""),
    platform: String(body.platform ?? ""),
  });
  const e = result.entitlement;
  return Response.json(
    {
      allowed: result.allowed,
      message: result.message ?? null,
      plan: e.planName,
      state: e.state,
      readOnly: e.readOnly,
      expiresAt: e.expiresAt?.toISOString() ?? null,
      canManage: session.orgRole === "owner" || session.orgRole === "admin",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
