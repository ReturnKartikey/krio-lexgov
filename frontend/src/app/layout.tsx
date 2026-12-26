import type { Metadata } from "next";
import { Inter, Playfair_Display, JetBrains_Mono } from "next/font/google";
import "@/styles/globals.css";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { SmoothScrollProvider } from "@/components/motion/SmoothScrollProvider";
import { ToastContainer } from "@/components/common/Toast";
import { CommandPalette } from "@/components/common/CommandPalette";
import { AuthProvider } from "@/components/auth/AuthProvider";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-serif",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://krio-rust.vercel.app"),
  title: {
    default: "KRIO : Regulatory Intelligence Platform",
    template: "%s",
  },
  description:
    "Audit-grade regulatory intelligence platform normalizing, searching, and analyzing enforcement orders from the Securities and Exchange Board of India (SEBI).",
  keywords: [
    "KRIO",
    "Regulatory Intelligence Platform",
    "SEBI Orders",
    "SEBI Adjudication",
    "Compliance Monitoring India",
    "RegTech",
    "Financial Regulations India",
  ],
  openGraph: {
    title: "KRIO : Regulatory Intelligence Platform",
    description:
      "Audit-grade regulatory intelligence platform normalizing, searching, and analyzing enforcement orders from SEBI.",
    url: "https://krio-rust.vercel.app",
    siteName: "KRIO",
    locale: "en_IN",
    type: "website",
  },
  icons: {
    icon: [
      { url: "/icon_logo.png", type: "image/png" },
      { url: "/k_glyph.png", type: "image/png" },
    ],
    shortcut: "/icon_logo.png",
    apple: "/icon_logo.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable} ${mono.variable}`}>
      <body className="min-h-screen flex flex-col bg-brivo-paper text-brivo-navy antialiased selection:bg-brivo-mist selection:text-brivo-navy">
        <AuthProvider>
          <SmoothScrollProvider>
            <Navbar />
            <main className="flex-1 w-full">{children}</main>
            <Footer />
            <ToastContainer />
            <CommandPalette />
          </SmoothScrollProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
