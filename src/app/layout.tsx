import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { ServiceWorkerRegister } from "@/components/service-worker-register";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: "경희언어심리지원센터",
    template: "%s | 경희언어심리지원센터",
  },
  description: "아동·보호자·일정·일지를 한 곳에서 관리합니다.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "경희언어심리지원센터",
    statusBarStyle: "default",
  },
  icons: {
    apple: "/icons/apple-touch-icon.png",
  },
  openGraph: {
    title: "경희언어심리지원센터",
    description: "아동·보호자·일정·일지를 한 곳에서 관리합니다.",
    locale: "ko_KR",
    type: "website",
    siteName: "경희언어심리지원센터",
    images: [
      {
        url: "/og/khcenter-og.png",
        width: 1200,
        height: 630,
        alt: "경희언어심리지원센터",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#4C7460",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* App Router head applies to every route; the rule targets pages/_document. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&family=Noto+Sans+KR:wght@300;400;500;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-ivory text-ink-900">
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
