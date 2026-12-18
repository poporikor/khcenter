import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { logoutAction } from "@/app/login/actions";
import { AppSidebar, MobileNav } from "@/components/app-nav";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireSession } from "@/lib/auth";
import { APP_NAME } from "@/lib/app";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  const { messages: m } = await getRequestMessages();

  return (
    <div className="min-h-screen pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-60">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-5 focus:py-3 focus:text-primary-foreground"
      >
        {m.header.skipToContent}
      </a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-ivory-300 bg-ivory lg:block">
        <div className="flex h-16 items-center border-b border-ivory-300 px-5">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2.5"
            aria-label={formatMessage(m.header.home, { app: APP_NAME })}
          >
            <Image
              src="/brand/khcenter-horizontal.png"
              alt="경희언어심리지원센터"
              width={1600}
              height={480}
              unoptimized
              className="h-9 w-auto"
            />
          </Link>
        </div>
        <div className="h-[calc(100%-4rem)]">
          <AppSidebar role={session.role} nav={m.nav} />
        </div>
      </aside>

      <header className="sticky top-0 z-20 border-b border-ivory-300 bg-ivory/95 backdrop-blur-sm">
        <div className="flex w-full items-center justify-between gap-2 px-4 py-2 sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-5 lg:hidden">
            <Link
              href="/"
              className="flex min-w-0 shrink-0 items-center gap-2.5"
              aria-label={formatMessage(m.header.home, { app: APP_NAME })}
            >
              <Image
                src="/brand/khcenter-horizontal.png"
                alt="경희언어심리지원센터"
                width={1600}
                height={480}
                priority
                unoptimized
                className="h-10 w-auto sm:h-12"
              />
            </Link>
          </div>
          <div className="hidden min-w-0 items-center gap-3 lg:flex">
            <Image
              src="/brand/wordmark-horizontal-light.png"
              alt={APP_NAME}
              width={2060}
              height={715}
              unoptimized
              className="h-8 w-auto"
            />
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden items-center gap-2 sm:flex">
              <span className="text-sm text-ink-700">{session.name}</span>
              <Badge variant="neutral">{m.roles[session.role]}</Badge>
            </div>
            <LanguageSwitcher label={m.language.label} className="max-w-[6.5rem]" />
            <form action={logoutAction}>
              <Button type="submit" variant="outline" size="sm" className="px-3 sm:px-4">
                {m.header.logout}
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
        {children}
      </main>

      <div
        data-bottom-nav
        className="fixed inset-x-0 bottom-0 z-20 border-t border-ivory-300 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(43_47_51_/_0.06)] lg:hidden"
      >
        <div className="mx-auto w-full max-w-2xl px-1">
          <MobileNav role={session.role} nav={m.nav} />
        </div>
      </div>
    </div>
  );
}
