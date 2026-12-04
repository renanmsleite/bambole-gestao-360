import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Providers } from "@/components/providers/providers";
import { PwaRegister } from "@/components/pwa/pwa";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Bambolê - Gestão 360°", template: "%s · Bambolê 360°" },
  description: "Toda a Bambolê. Em um só lugar.",
  robots: { index: false, follow: false },
  applicationName: "Bambolê 360",
  appleWebApp: { capable: true, title: "Bambolê 360", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F8F5EF" }, { media: "(prefers-color-scheme: dark)", color: "#14110E" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh font-sans">
        <Providers>{children}</Providers>
        <PwaRegister />
      </body>
    </html>
  );
}
