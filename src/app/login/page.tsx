import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { loginAction } from "./actions";
import { StatusMessage } from "@/components/status-message";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSession } from "@/lib/auth";
import { APP_FULL_NAME } from "@/lib/app";

export const metadata: Metadata = { title: "로그인" };

const DEMO_ACCOUNTS = [
  ["원장", "owner@khcenter.test", "Owner1234!"],
  ["실장", "manager@khcenter.test", "Manager1234!"],
  ["치료사", "therapist@khcenter.test", "Therapist1234!"],
  ["보호자", "guardian@khcenter.test", "Guardian1234!"],
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await getSession();
  if (session) redirect("/");

  const { error } = await searchParams;
  const errorMessage =
    error === "invalid"
      ? "이메일 또는 비밀번호가 맞지 않습니다."
      : error === "empty"
        ? "이메일과 비밀번호를 모두 입력해 주세요."
        : null;

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-8 sm:py-12">
      <Card className="w-full max-w-4xl overflow-hidden rounded-2xl md:grid md:grid-cols-[1.1fr_1fr]">
        <section className="flex flex-col justify-between gap-8 bg-sage-50 p-6 sm:p-10">
          <div>
            <Image
              src="/brand/khcenter-horizontal.png"
              alt="경희언어심리지원센터"
              width={1600}
              height={480}
              priority
              unoptimized
              className="h-auto w-full max-w-xs sm:max-w-sm"
            />
            <p className="mt-5 text-sm font-semibold tracking-[0.14em] text-sage-700">
              {APP_FULL_NAME}
            </p>
            <h1 className="mt-2 font-display text-3xl leading-tight font-bold text-brand-ink sm:text-4xl">
              오늘 할 일부터
              <br />
              한 화면에.
            </h1>
            <p className="mt-4 max-w-sm text-base leading-relaxed text-ink-700">
              원장·실장·치료사·보호자가 같은 기록을 역할에 맞게 봅니다.
            </p>
          </div>
          <ul className="space-y-2.5 text-sm text-ink-700">
            {["오늘 일정과 미작성 일지", "아동·보호자 기록", "휴대폰에서도 같은 화면"].map(
              (item) => (
                <li key={item} className="flex items-start gap-2">
                  <span aria-hidden className="font-semibold text-sage-600">
                    ✓
                  </span>
                  {item}
                </li>
              ),
            )}
          </ul>
        </section>

        <section className="p-6 sm:p-10">
          <h2 className="text-xl font-semibold text-ink-900">로그인</h2>
          <p className="mt-1 text-sm text-ink-700">센터에서 받은 이메일과 비밀번호를 입력하세요.</p>
          {errorMessage ? (
            <StatusMessage tone="error" className="mt-4">
              {errorMessage}
            </StatusMessage>
          ) : null}

          <form action={loginAction} className="mt-6 space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email">이메일</Label>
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
              <Label htmlFor="password">비밀번호</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </div>
            <Button type="submit" className="w-full">
              로그인
            </Button>
          </form>

          <details className="mt-6 rounded-lg border border-ivory-300 bg-ivory-100 p-4 text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-ink-900">
              데모 계정 보기
            </summary>
            <ul className="space-y-2 text-ink-700">
              {DEMO_ACCOUNTS.map(([role, email, password]) => (
                <li key={email} className="flex flex-col gap-0.5">
                  <span className="font-medium text-ink-900">{role}</span>
                  <code className="break-all text-xs">
                    {email} / {password}
                  </code>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-700">모두 시험용 가짜 데이터입니다.</p>
          </details>
        </section>
      </Card>
    </main>
  );
}
