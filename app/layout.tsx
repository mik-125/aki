import type { Metadata, Viewport } from "next";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import NavDropdown from "../components/NavDropdown";
import "./globals.css";

const appName = "AKI / 空き";

export const metadata: Metadata = {
  title: { default: appName, template: `%s | ${appName}` },
  description: "Find free study rooms at Waseda University.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon-192.png",
    apple: "/icon-192.png",
  },
};

export const viewport: Viewport = { themeColor: "#faf7f3" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-paper font-sans text-ink antialiased">
        <header className="border-b border-line">
          <div className="mx-auto flex min-h-18 max-w-5xl items-center justify-between gap-3 px-5 py-2 sm:px-8">
            <Link href="/" className="flex min-h-11 items-center gap-2.5 rounded-xl font-bold">
              <Image src="/icon-192.png" alt="" width={38} height={38} unoptimized className="shrink-0 rounded-xl" />
              <span className="text-xl tracking-tight">AKI</span>
              <span lang="ja" className="border-l border-line pl-2.5 text-sm font-semibold text-maroon">空き</span>
            </Link>
            <NavDropdown />
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-5 pt-5 pb-14 sm:px-8 sm:pt-10">
          {children}
        </main>
      </body>
    </html>
  );
}
