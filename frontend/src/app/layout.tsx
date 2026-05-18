import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { TriageProvider } from "@/components/TriageContext";
import KineticGrid from "@/components/KineticGrid";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "PulmoGemma - COPD Triage",
  description: "Advanced Multi-Modal Respiratory Triage",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-slate-950 text-slate-100 min-h-screen relative overflow-x-hidden`}
      >
        <KineticGrid />
        <TriageProvider>
          <main className="max-w-4xl mx-auto p-4 md:p-8 relative z-10">
            {children}
          </main>
        </TriageProvider>
      </body>
    </html>
  );
}

