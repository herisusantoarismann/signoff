import type { Metadata } from "next";
import { Schibsted_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/providers/ToastProvider";
import { getMetadataBaseUrl } from "@/lib/seo/review-metadata";

const schibstedGrotesk = Schibsted_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ui",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: getMetadataBaseUrl(),
  title: "SignOff — Visual Review & Revision Control Built for Clean Client Sign-Off",
  description:
    "Pin the feedback. Lock the sign-off. Review desain, bandingkan versi sebelum-sesudah, dan kunci ACC klien tanpa login.",
  icons: {
    icon: [
      { url: "/brand/favicon.svg", type: "image/svg+xml" },
      { url: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/brand/apple-touch-icon.png",
  },
  openGraph: {
    title: "SignOff — Visual Review & Client Sign-Off",
    description:
      "Review desain, taruh pin revisi langsung di gambar, bandingkan v1 vs v2, dan kunci persetujuan ACC klien.",
    type: "website",
    siteName: "SignOff",
    images: [{ url: "/brand/icon-192.png", width: 192, height: 192, alt: "SignOff" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={`${schibstedGrotesk.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-[#F3F3EF] text-[#141414] antialiased font-sans">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
