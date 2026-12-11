import type { Branding } from "@/lib/branding";

/** The organisation's logo and name (branding), e.g. at the top of the admin panel. */
export function OrgBadge({ branding }: { branding: Branding }) {
  return (
    <span className="inline-flex items-center gap-2">
      {branding.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- small data: URL logo
        <img
          src={branding.logoUrl}
          alt=""
          className="size-9 rounded-lg border-2 bg-white object-contain p-0.5"
          style={{ borderColor: branding.primaryColor ?? "var(--color-line, #ddd)" }}
        />
      )}
      <span className="font-semibold" style={branding.primaryColor ? { color: branding.primaryColor } : undefined}>
        {branding.displayName}
      </span>
    </span>
  );
}
