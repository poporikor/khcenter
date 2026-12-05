import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { ServiceWorkerRegister } from "@/components/service-worker-register";

export const metadata: Metadata = {
  title: {
    default: "경희언어발달센터 운영",
    template: "%s | 경희언어발달센터",
  },
  description: "아동·보호자·일정·회기 일지를 한 곳에서 관리하는 센터 운영 MVP",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "경희센터 운영",
    statusBarStyle: "default",
  },
  icons: {
    apple: "/icons/apple-touch-icon.png",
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
      <body className="min-h-screen bg-ivory text-ink-900">
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
