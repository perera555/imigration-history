import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Playfair_Display } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { Suspense } from "react";
import { InstallButton } from "@/components/InstallButton";
import { HeaderAccount } from "@/components/HeaderAccount";
import { ThemeToggle } from "@/components/ThemeToggle";
import { OfflineBanner, OnlinePill } from "@/components/OnlineDot";
import { Toaster } from "@/components/Toaster";
import { AppVersion, UpdateChecker } from "@/components/UpdateChecker";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const serif = Playfair_Display({ variable: "--font-serif", subsets: ["latin"], weight: ["600", "700"] });

// Customer quick-start guide (shared view-only page). Override with NEXT_PUBLIC_HELP_URL.
const HELP_URL = process.env.NEXT_PUBLIC_HELP_URL || "https://claude.ai/artifact/TX92i6uoTdZhVhnHinAVdG";

export const metadata: Metadata = {
  title: { default: "Immigration History", template: "%s · Immigration History" },
  description: "Travel identity card and previous immigration history, ready to download as PDF.",
  appleWebApp: { capable: true, title: "Immigration", statusBarStyle: "black-translucent" },
  icons: { icon: "/favicon.ico", apple: "/icons/apple-touch-icon.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0b1f3a",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${serif.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Applies the saved theme before the page paints (no light flash in dark mode). */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("ih-theme")||"system";document.documentElement.dataset.theme=t==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):t}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col font-sans">
        <header className="sticky top-0 z-30 border-b border-white/10 bg-navy/95 text-white backdrop-blur supports-[backdrop-filter]:bg-navy/85">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-gold-soft to-gold text-navy shadow-inner">
                <GlobeIcon />
              </span>
              <span className="leading-tight">
                <span className="block font-serif text-lg font-semibold">Immigration History</span>
                <span className="hidden text-[11px] uppercase tracking-[0.2em] text-gold-soft/80 sm:block">
                  Travel record
                </span>
              </span>
            </Link>
            <nav className="ml-auto flex items-center gap-1.5 sm:gap-2">
              <OnlinePill />
              <InstallButton />
              <ThemeToggle />
              <Suspense fallback={<span className="size-9 animate-pulse rounded-full bg-white/10" />}>
                <HeaderAccount />
              </Suspense>
            </nav>
          </div>
          <OfflineBanner />
        </header>
        <Toaster />
        <UpdateChecker />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:py-10">{children}</main>
        <footer className="mt-8 border-t border-line bg-navy text-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-6">
            <div className="mr-auto">
              <p className="font-serif text-base font-semibold">Immigration History</p>
              <p className="text-xs text-white/60">Personal immigration record · Private &amp; confidential</p>
              <p className="mt-1 text-[11px] text-white/40">
                <AppVersion />
              </p>
              <p className="mt-1 flex gap-3 text-[11px] text-white/60">
                <Link href="/legal/terms" className="hover:text-white">Terms</Link>
                <Link href="/legal/privacy" className="hover:text-white">Privacy</Link>
                <Link href="/install" className="hover:text-white">Install app</Link>
                <a href={HELP_URL} target="_blank" rel="noopener noreferrer" className="hover:text-white">
                  Help
                </a>
              </p>
            </div>
            <Link href="/admin" className="btn btn-gold">
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
              Admin panel
            </Link>
          </div>
        </footer>
      </body>
    </html>
  );
}

function GlobeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" />
    </svg>
  );
}
