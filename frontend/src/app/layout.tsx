import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";

import Nav from "@/components/Nav";
import Providers from "@/components/Providers";

import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "SuriaJohor — Solar for Johor's SMEs",
  description: "AI roof scans, solar savings reports and vetted local installers for SMEs in Johor's industrial parks.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-slate-50 text-slate-900">
        <Providers>
          <Suspense fallback={<div className="h-[57px] border-b border-slate-200 bg-white" />}>
            <Nav />
          </Suspense>
          <main className="flex-1">{children}</main>
          <footer className="print:hidden border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
            SuriaJohor · Johor Innovation Challenge · Map data © OpenStreetMap contributors · Solar yield: PVGIS (EU JRC)
          </footer>
        </Providers>
      </body>
    </html>
  );
}
