import Link from "next/link";
import type { FamilySummary } from "@/lib/family/data";
import { CreateFamilyForm } from "./FamilyForms";

/** The families an account can open, plus "Create family". Shared by /family and the admin panel. */
export function FamilyList({
  families,
  canCreate,
  customer,
  query = "",
  action,
}: {
  families: FamilySummary[];
  canCreate: boolean;
  customer: boolean;
  /** Current search text, and the page the search form submits to. */
  query?: string;
  action: string;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-4">
        <form action={action} role="search" className="flex flex-wrap gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search families</span>
            <span aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft">
              🔍
            </span>
            <input
              type="search"
              name="q"
              defaultValue={query}
              maxLength={80}
              placeholder="Search by family name, person's name or passport number"
              className="field pl-10"
            />
          </label>
          <button className="btn btn-gold">Search</button>
          {query && (
            <a href={action} className="btn btn-ghost">
              Clear
            </a>
          )}
        </form>
        {query && (
          <p className="text-sm text-ink-soft">
            {families.length} {families.length === 1 ? "family" : "families"} found for “{query}”
          </p>
        )}
        {families.length ? (
          <ul className="grid gap-4 sm:grid-cols-2">
            {families.map((f) => (
              <li key={f.id}>
                <Link href={`/family/${f.id}`} className="id-card group block rounded-3xl p-5 transition-transform hover:-translate-y-1">
                  <div className="relative z-10">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[#e2c574]">Family</p>
                    <p className="mt-1 truncate font-serif text-xl font-bold text-white">{f.name}</p>
                    <div className="mt-4 flex items-center">
                      <div className="flex -space-x-3">
                        {f.photos.map((src, i) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={i} src={src} alt="" className="size-10 rounded-full border-2 border-[#0b1f3a] object-cover" />
                        ))}
                      </div>
                      <span className="ml-3 text-sm text-white/75">
                        {f.memberCount} {f.memberCount === 1 ? "member" : "members"}
                      </span>
                      <span className="ml-auto text-xs font-semibold text-[#ecd9a4] group-hover:underline">Open →</span>
                    </div>
                    {customer && !f.owner && <p className="mt-2 text-xs text-white/60">You were invited to this family</p>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : query ? (
          <div className="panel p-8 text-center">
            <p className="font-serif text-xl font-semibold text-navy">No family found</p>
            <p className="mt-2 text-ink-soft">Check the spelling, or try part of the name or passport number.</p>
          </div>
        ) : (
          <div className="panel p-8 text-center">
            <p className="font-serif text-xl font-semibold text-navy">No families yet</p>
            <p className="mt-2 text-ink-soft">
              Create a family to see everyone&apos;s travel card, trips, visas and hotels together. Each person keeps their own record.
            </p>
          </div>
        )}
      </div>
      {canCreate && (
        <aside className="panel h-fit space-y-3 p-5 sm:p-6">
          <h2 className="font-serif text-xl font-bold text-navy">Create a family</h2>
          <CreateFamilyForm customer={customer} />
        </aside>
      )}
    </div>
  );
}
