import { SignedOutCleanup } from "@/components/SignedOutCleanup";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      {/* After signing out: remove records saved on this device for offline use. */}
      <SignedOutCleanup />
      <Suspense>
        <Login searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Login({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const wantsAdmin = (await searchParams).as === "admin";
  const session = await getSession().catch(() => null);
  if (session) {
    if (session.role === "admin") redirect("/admin");
    // A signed-in user asking for the admin panel sees the admin sign-in to switch account.
    if (!wantsAdmin) redirect("/account");
    return (
      <>
        <p className="mx-auto mt-6 max-w-md rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          You are signed in as <strong>{session.email}</strong>, which is not an admin account. Sign in
          with an admin account to open the admin panel.
        </p>
        <LoginForm />
      </>
    );
  }
  return <LoginForm />;
}
