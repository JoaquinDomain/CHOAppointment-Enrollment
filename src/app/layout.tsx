import type { Metadata } from "next";
import { headers } from "next/headers";
import { Inter } from "next/font/google";
import "./globals.css";
import HydrationPing from "@/components/HydrationPing";
import Navigation from "@/components/Navigation";
import PrivacyPolicyLink from "@/components/PrivacyPolicyLink";
import { PAGE_HEALTH_SCRIPT } from "@/lib/pageHealth";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL ||
      "https://cho-appointment-services.bacolodcity.gov.ph",
  ),
  title: "CHO City Health Appointment System - Bacolod City Health Office",
  description:
    "Book a City Health Office appointment in Bacolod. Choose a date and service, complete your patient record, and keep your QR confirmation for your visit.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: PAGE_HEALTH_SCRIPT }}
        />
        <HydrationPing />
        <Navigation />
        <main className="flex-1">{children}</main>
        <footer className="border-t border-slate-300/70">
          <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-4 py-6 text-center text-xs text-slate-500 sm:flex-row sm:px-6 sm:text-left">
            <p>
              <span className="font-medium text-slate-800">CHO Bacolod</span> · City Health
              Office · Monday–Friday, 8:00 AM onwards
            </p>
            <div className="flex flex-col items-center gap-1 sm:flex-row sm:gap-4">
              <PrivacyPolicyLink variant="muted" className="text-xs" />
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
