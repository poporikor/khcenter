import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { loginAction } from "./actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSession } from "@/lib/auth";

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
      <Card className="w-full max-w-4xl overflow-hidden rounded-2xl md:grid md:grid-cols-[1.05fr_1fr]">
        <section className="flex flex-col justify-between gap-10 bg-sage-50 p-7 sm:p-10">
          <div>
            <Image
              src="/brand/khcenter-horizontal.png"
              alt="경희언어발달센터"
              width={1600}
              height={480}
              priority
              className="h-16 w-auto sm:h-20"
            />
            <h1 className="mt-4 text-3xl leading-tight font-semibold text-brand-ink sm:text-4xl">
              오늘 할 일부터
              <br />
              한 화면에.
            </h1>
            <p className="mt-4 max-w-sm text-base leading-relaxed text-ink-700">
              원장·실장·치료사·보호자가 같은 기록을 역할에 맞게 봅니다.
            </p>
          </div>
          <ul className="space-y-2 text-sm text-ink-700">
            <li>✓ 오늘 일정과 미작성 일지</li>
            <li>✓ 아동·보호자 N:M 연결</li>
            <li>✓ 테넌트별 데이터 격리(RLS)</li>
          </ul>
        </section>

        <section className="p-7 sm:p-10">
          <h2 className="text-xl font-semibold text-ink-900">로그인</h2>
          {errorMessage ? (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-destructive/30 bg-danger-bg px-3 py-2 text-sm text-danger-ink"
            >
              {errorMessage}
            </p>
          ) : null}

          <form action={loginAction} className="mt-6 space-y-4">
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

          <details className="mt-6 rounded-lg border border-ivory-300 bg-ivory-100 p-3 text-sm">
            <summary className="cursor-pointer font-semibold text-ink-900">데모 계정 보기</summary>
            <ul className="mt-3 space-y-2 text-ink-700">
              {DEMO_ACCOUNTS.map(([role, email, password]) => (
                <li key={email} className="flex flex-col gap-0.5">
                  <span className="font-medium text-ink-900">{role}</span>
                  <code className="break-all text-xs">
                    {email} / {password}
                  </code>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-700">모두 가짜 데이터입니다.</p>
          </details>

          <p className="mt-6 text-xs text-ink-700">
            <Link href="/manifest.webmanifest" className="text-sage-600 underline">
              PWA 설치 정보
            </Link>
          </p>
        </section>
      </Card>
    </main>
  );
}
