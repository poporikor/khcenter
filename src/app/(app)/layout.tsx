import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { logoutAction } from "@/app/login/actions";
import { AppNav } from "@/components/app-nav";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireSession } from "@/lib/auth";
import { APP_NAME, APP_NAME_EN } from "@/lib/app";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  const { messages: m } = await getRequestMessages();

  return (
    <div className="min-h-screen pb-[calc(8rem+env(safe-area-inset-bottom))] lg:pb-0">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-5 focus:py-3 focus:text-primary-foreground"
      >
        {m.header.skipToContent}
      </a>
      <header className="border-b border-ivory-300 bg-ivory/95">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 py-2 sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-5">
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
              <span className="hidden min-w-0 sm:block">
                <span className="block font-display text-sm leading-tight font-bold text-ink-900 sm:text-base">
                  {APP_NAME}
                </span>
                <span className="block text-[9px] font-semibold tracking-[0.12em] text-ink-700 uppercase sm:text-[10px]">
                  {APP_NAME_EN}
                </span>
              </span>
            </Link>
            <div className="hidden lg:block">
              <AppNav role={session.role} nav={m.nav} />
            </div>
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

      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        {children}
      </main>

      <div
        data-bottom-nav
        className="fixed inset-x-0 bottom-0 z-20 border-t border-ivory-300 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(43_47_51_/_0.06)] lg:hidden"
      >
        <div className="mx-auto w-full max-w-6xl">
          <AppNav mobile role={session.role} nav={m.nav} />
        </div>
      </div>
    </div>
  );
}
