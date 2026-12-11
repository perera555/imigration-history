import { getSession, hasPermission } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { paddleApi } from "@/lib/paddle";

/** Opens the invoice PDF of one payment (Paddle's link), for the organisation's billing managers only. */
export async function GET(_req: Request, ctx: RouteContext<"/api/billing/invoice/[id]">) {
  const session = await getSession();
  if (!session || !hasPermission(session, "billing.manage")) return new Response("Not allowed.", { status: 403 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const payment = await prisma().payment.findFirst({ where: { id, organizationId: session.organizationId } });
  if (!payment) return new Response("Not found", { status: 404 });
  try {
    const invoice = await paddleApi<{ url?: string }>(`/transactions/${payment.providerTransactionId}/invoice`);
    if (!invoice.url?.startsWith("https://")) throw new Error("No invoice link.");
    return Response.redirect(invoice.url, 302);
  } catch {
    return new Response("The invoice isn't available right now. Try again later.", { status: 502 });
  }
}
