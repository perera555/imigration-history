import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, hasPermission } from "@/lib/session";
import { paddleConfigured, paddleEnvironment } from "@/lib/paddle";
import { PaddleCheckoutButton } from "@/components/PaddleCheckout";
import { money } from "@/app/platform/ui";

export const metadata: Metadata = { title: "Pricing" };

const FEATURE_LABEL: Record<string, string> = {
  profiles: "Traveller profiles",
  passports: "Passports & expiry",
  visas: "Visa records",
  trips: "Immigration & travel history",
  boarding_passes: "Boarding passes",
  documents: "Document storage",
  pdf_reports: "PDF reports",
  ai_scan: "AI document scanning",
  backup_restore: "Backup & restore",
  employees: "Employee accounts",
  customer_portal: "Customer portal",
  reports: "Business reports",
  branding: "Your branding",
  analytics: "Analytics",
  branches: "Multiple branches",
  api: "API access",
  central_reporting: "Central reporting",
  custom_branding: "Custom branding",
};

export default function PricingPage({ searchParams }: PageProps<"/pricing">) {
  return (
    <div className="space-y-8">
      <div className="text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Plans</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-navy sm:text-4xl">Pricing</h1>
        <p className="mx-auto mt-2 max-w-2xl text-ink-soft">
          For families, travellers, travel and immigration agencies. Your records are never deleted when a plan ends.
        </p>
      </div>
      <Suspense fallback={<div className="panel h-96 animate-pulse" />}>
        <Plans searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Plans({ searchParams }: { searchParams: PageProps<"/pricing">["searchParams"] }) {
  await connection();
  const yearly = (await searchParams).billing === "yearly";
  const [plans, session] = await Promise.all([
    prisma().plan.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    getSession().catch(() => null),
  ]);
  const ready = paddleConfigured();
  const canBuy = !!session && hasPermission(session, "billing.manage");
  const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN ?? "";

  return (
    <div className="space-y-6">
      <div className="flex justify-center">
        <div className="inline-flex rounded-full border border-line bg-card p-1 text-sm font-semibold">
          <Link href="/pricing" className={`rounded-full px-4 py-1.5 ${!yearly ? "bg-navy text-white" : "text-ink-soft"}`}>
            Monthly
          </Link>
          <Link href="/pricing?billing=yearly" className={`rounded-full px-4 py-1.5 ${yearly ? "bg-navy text-white" : "text-ink-soft"}`}>
            Yearly · 2 months free
          </Link>
        </div>
      </div>
      {!ready && (
        <p className="panel mx-auto max-w-2xl p-4 text-center text-sm text-ink-soft">
          Online payment is being set up. To buy a licence now, contact us; you&apos;ll receive a licence key to enter under Licence &amp; devices.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {plans.map((p) => {
          const l = (p.limits ?? {}) as Record<string, number | null>;
          const price = yearly ? p.priceYearlyCents : p.priceMonthlyCents;
          const priceId = yearly ? p.paddlePriceYearly : p.paddlePriceMonthly;
          const lim = (v: number | null | undefined, word: string) => (v === null || v === undefined ? `Unlimited ${word}` : `${v} ${word}`);
          return (
            <div key={p.code} className={`panel flex flex-col p-5 ${p.code === "business_starter" ? "ring-2 ring-gold" : ""}`}>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">{p.edition}</p>
              <h2 className="mt-1 font-serif text-xl font-bold text-navy">{p.name}</h2>
              <p className="mt-3 text-3xl font-bold text-navy">
                {money(price, p.currency)}
                <span className="text-sm font-normal text-ink-soft">{price ? (yearly ? " / year" : " / month") : ""}</span>
              </p>
              <ul className="mt-4 flex-1 space-y-1.5 text-sm">
                <li>✓ {lim(l.customers, "traveller records")}</li>
                <li>✓ {lim(l.users, "accounts")}</li>
                <li>✓ {lim(l.devices, "devices")}</li>
                {p.features.map((f) => (
                  <li key={f} className="text-ink-soft">
                    ✓ {FEATURE_LABEL[f] ?? f}
                  </li>
                ))}
              </ul>
              <div className="mt-5">
                {p.code === "free" ? (
                  <Link href={session ? "/admin/licence" : "/register"} className="btn btn-ghost w-full">
                    {session ? "Your plan options" : "Start free"}
                  </Link>
                ) : ready && priceId && canBuy && session ? (
                  <PaddleCheckoutButton
                    priceId={priceId}
                    organizationId={session.organizationId}
                    email={session.email}
                    token={token}
                    environment={paddleEnvironment()}
                    label={`Choose ${p.name}`}
                  />
                ) : ready && priceId && !session ? (
                  <Link href="/register" className="btn btn-primary w-full">
                    Create account to buy
                  </Link>
                ) : (
                  <span className="btn btn-ghost w-full cursor-default opacity-70">{session && !canBuy ? "Ask your organisation owner" : "Contact us"}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-center text-xs text-ink-soft">
        Payments are processed by Paddle, our merchant of record, who handles taxes and invoices. Cancel any time: your plan stays until the end of the paid period, and your
        records are always kept.
      </p>
    </div>
  );
}
