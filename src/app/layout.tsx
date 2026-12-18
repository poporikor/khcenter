import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import "./globals.css";
import { AccessibilityViewportSync } from "@/components/accessibility-viewport-sync";
import { LanguageProvider } from "@/components/language-provider";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import { isPinchZoomCookieAllowed, PINCH_ZOOM_COOKIE } from "@/lib/accessibility";
import { APP_DESCRIPTION, APP_FULL_NAME, APP_NAME } from "@/lib/app";
import { getRequestLocale } from "@/lib/i18n/server";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: APP_FULL_NAME,
    template: `%s | ${APP_NAME}`,
  },
  description: APP_DESCRIPTION,
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: APP_NAME,
    statusBarStyle: "default",
  },
  icons: {
    icon: "/favicon.ico",
    apple: "/icons/apple-touch-icon.png",
  },
  openGraph: {
    title: APP_FULL_NAME,
    description: APP_DESCRIPTION,
    locale: "ko_KR",
    type: "website",
    siteName: APP_NAME,
    images: [
      {
        url: "/og/khcenter-og.png",
        width: 1200,
        height: 630,
        alt: APP_FULL_NAME,
      },
    ],
  },
};

export async function generateViewport(): Promise<Viewport> {
  const cookieStore = await cookies();
  const pinchZoomAllowed = isPinchZoomCookieAllowed(cookieStore.get(PINCH_ZOOM_COOKIE)?.value);

  if (pinchZoomAllowed) {
    return {
      themeColor: "#4C7460",
      width: "device-width",
      initialScale: 1,
      viewportFit: "cover",
    };
  }

  return {
    themeColor: "#4C7460",
    width: "device-width",
    initialScale: 1,
    maximumScale: 1,
    userScalable: false,
    viewportFit: "cover",
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getRequestLocale();
  const cookieStore = await cookies();
  const pinchZoomAllowed = isPinchZoomCookieAllowed(cookieStore.get(PINCH_ZOOM_COOKIE)?.value);
  return (
    <html lang={locale} data-pinch-zoom={pinchZoomAllowed ? "on" : "off"}>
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
        <AccessibilityViewportSync initialAllowed={pinchZoomAllowed} />
        <LanguageProvider initialLocale={locale}>{children}</LanguageProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
