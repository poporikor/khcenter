import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { loginAction } from "./actions";
import { LanguageSwitcher } from "@/components/language-switcher";
import { StatusMessage } from "@/components/status-message";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSession } from "@/lib/auth";
import { APP_FULL_NAME } from "@/lib/app";
import { getRequestMessages } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.login.metaTitle };
}

const DEMO_ACCOUNTS = [
  ["owner", "owner@khcenter.test", "Owner1234!"],
  ["manager", "manager@khcenter.test", "Manager1234!"],
  ["therapist", "therapist@khcenter.test", "Therapist1234!"],
  ["guardian", "guardian@khcenter.test", "Guardian1234!"],
] as const;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await getSession();
  if (session) redirect("/");

  const { messages: m } = await getRequestMessages();
  const { error } = await searchParams;
  const errorMessage =
    error === "invalid" ? m.login.errorInvalid : error === "empty" ? m.login.errorEmpty : null;

  return (
    <main className="flex min-h-screen flex-col px-4 py-4 sm:py-6">
      <div className="flex justify-end">
        <LanguageSwitcher label={m.language.label} />
      </div>
      <div className="flex flex-1 items-start justify-center py-2 sm:py-4 md:items-center md:py-8">
        <Card className="w-full max-w-4xl overflow-hidden rounded-2xl md:grid md:grid-cols-[1.1fr_1fr]">
        <section className="flex flex-col justify-between bg-sage-50 p-4 md:gap-8 md:p-10">
          <div>
            <Image
              src="/brand/khcenter-horizontal.png"
              alt="경희언어심리지원센터"
              width={1600}
              height={480}
              priority
              unoptimized
              className="h-8 w-auto md:h-auto md:w-full md:max-w-sm"
            />
            <p className="mt-2 text-xs font-semibold tracking-[-0.01em] text-sage-700 md:mt-5 md:text-sm">
              {APP_FULL_NAME}
            </p>
            <h1 className="mt-4 hidden font-display text-3xl leading-tight font-bold text-brand-ink sm:text-4xl md:block">
              {m.login.heroLine1}
              <br />
              {m.login.heroLine2}
            </h1>
            <p className="mt-4 hidden max-w-sm text-base leading-relaxed text-ink-700 md:block">
              {m.login.heroDescription}
            </p>
          </div>
          <ul className="hidden space-y-2.5 text-sm text-ink-700 md:block">
            {[m.login.bullet1, m.login.bullet2, m.login.bullet3].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span aria-hidden className="font-semibold text-sage-600">
                  ✓
                </span>
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col justify-center p-5 md:p-10">
          <h2 className="text-lg font-semibold text-ink-900 md:text-xl">{m.login.heading}</h2>
          <p className="mt-0.5 text-xs text-ink-700 md:mt-1 md:text-sm">{m.login.subtitle}</p>
          {errorMessage ? (
            <StatusMessage tone="error" className="mt-3 md:mt-4">
              {errorMessage}
            </StatusMessage>
          ) : null}

          <form action={loginAction} className="mt-4 space-y-3.5 md:mt-6 md:space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email">{m.login.email}</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                placeholder="owner@khcenter.test"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">{m.login.password}</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </div>
            <Button type="submit" className="w-full">
              {m.login.submit}
            </Button>
          </form>

          <details open className="mt-5 rounded-xl border border-ivory-300 bg-ivory-100/80 p-4 text-sm md:mt-6">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-ink-900">
              {m.login.demoSummary}
            </summary>
            <ul className="mt-3 space-y-2.5 text-ink-700">
              {DEMO_ACCOUNTS.map(([role, email, password]) => (
                <li
                  key={email}
                  className="flex items-center justify-between gap-3 rounded-lg border border-ivory-200 bg-white/80 px-3 py-2"
                >
                  <span className="min-w-0">
                    <span className="block font-medium text-ink-900">{m.roles[role]}</span>
                    <code className="block break-all text-xs">{email}</code>
                  </span>
                  <form action={loginAction}>
                    <input type="hidden" name="email" value={email} />
                    <input type="hidden" name="password" value={password} />
                    <Button
                      type="submit"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                    >
                      {m.login.demoQuick}
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-700">{m.login.demoNote}</p>
          </details>
        </section>
        </Card>
      </div>
    </main>
  );
}
