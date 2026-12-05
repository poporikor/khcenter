import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { logoutAction } from "@/app/login/actions";
import { AppNav } from "@/components/app-nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireSession, ROLE_LABEL } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();

  return (
    <div className="min-h-screen pb-24 lg:pb-0">
      <header className="border-b border-ivory-300 bg-ivory/95">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/" className="flex items-center">
              <Image
                src="/brand/khcenter-horizontal.png"
                alt="경희언어발달센터"
                width={1600}
                height={480}
                priority
                className="h-12 w-auto sm:h-14"
              />
            </Link>
            <div className="hidden lg:block">
              <AppNav />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 sm:flex">
              <span className="text-sm text-ink-700">{session.name}</span>
              <Badge variant="neutral">{ROLE_LABEL[session.role]}</Badge>
            </div>
            <form action={logoutAction}>
              <Button type="submit" variant="outline" size="sm">
                로그아웃
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-ivory-300 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        <div className="mx-auto w-full max-w-5xl">
          <AppNav mobile />
        </div>
      </div>
    </div>
  );
}
