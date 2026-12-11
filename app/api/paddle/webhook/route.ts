import { verifyPaddleSignature, type PaddleEvent } from "@/lib/paddle-core";
import { processPaddleEvent } from "@/lib/paddle";

/**
 * Paddle notifications (set this URL as a notification destination in Paddle: /api/paddle/webhook).
 * The raw body's signature is checked with PADDLE_WEBHOOK_SECRET before anything is read or stored.
 * Answers 200 quickly once handled (or already handled); 5xx makes Paddle retry later.
 */
export async function POST(request: Request) {
  const secret = process.env.PADDLE_WEBHOOK_SECRET;
  if (!secret) return new Response("Payments are not set up.", { status: 503 });
  const raw = await request.text();
  if (raw.length > 1_000_000) return new Response("Too large.", { status: 413 });
  if (!verifyPaddleSignature(request.headers.get("paddle-signature"), raw, secret)) {
    return new Response("Invalid signature.", { status: 401 });
  }
  let event: PaddleEvent;
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON.", { status: 400 });
  }
  if (typeof event?.event_id !== "string" || typeof event?.event_type !== "string" || typeof event?.data !== "object") {
    return new Response("Not a Paddle event.", { status: 400 });
  }
  try {
    const result = await processPaddleEvent(event);
    return Response.json({ ok: true, result });
  } catch (error) {
    console.error("Paddle webhook failed:", event.event_type, event.event_id, error);
    return new Response("Could not process the event.", { status: 500 });
  }
}
