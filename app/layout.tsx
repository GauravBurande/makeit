import type { Metadata } from "next";
import { Manrope } from "next/font/google";
import "./globals.css";
import { getSEOTags } from "@/lib/seo";
import configs from "@/config";
import ClientLayout from "@/components/layout-client";

const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope" });

export const metadata: Metadata = getSEOTags({
  title: "MakeIt | AI interior design from a photo of your room",
  description: configs.description,
  keywords: ["AI interior design", "room redesign", "virtual staging", "furnish empty room photo"],
  extraTags: {
    metadataBase: new URL(`https://${configs.domain}/`),
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
  },
});

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={manrope.className}>
        <ClientLayout>{children}</ClientLayout>
      </body>
    </html>
  );
}
