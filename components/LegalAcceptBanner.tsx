import Link from "next/link";
import { getSession } from "@/lib/session";
import { pendingAcceptances } from "@/lib/legal";
import { acceptLegal } from "@/lib/legal-actions";

/** Asks the signed-in account to accept updated legal documents (shown at the top of the admin panel / account). */
export async function LegalAcceptBanner() {
  const session = await getSession();
  if (!session) return null;
  const pending = await pendingAcceptances(session.adminId);
  if (!pending.length) return null;
  return (
    <div className="panel space-y-2 border-l-4 border-l-gold p-4 text-sm" role="status" data-legal-banner>
      <p className="font-semibold text-navy">Please review and accept our updated documents</p>
      {pending.map((d) => (
        <form key={d.id} action={acceptLegal.bind(null, d.id!)} className="flex flex-wrap items-center gap-3">
          <Link href={`/legal/${d.kind}`} target="_blank" className="underline">
            {d.title} (version {d.version})
          </Link>
          <button className="btn btn-primary py-1">I accept</button>
        </form>
      ))}
    </div>
  );
}
