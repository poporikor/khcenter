import type { Metadata } from "next";
import Link from "next/link";
import { StatusMessage } from "@/components/status-message";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getRequestMessages } from "@/lib/i18n/server";
import { onboardingAction } from "./actions";

export const metadata: Metadata = { title: "센터 셀프 온보딩" };

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  const { messages: m } = await getRequestMessages();
  const params = await searchParams;
  const t = m.onboarding;

  if (params.done) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-4 py-12">
        <Card>
          <CardHeader>
            <CardTitle>{t.doneTitle}</CardTitle>
            <CardDescription>{t.doneIntro}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="list-disc space-y-1 pl-5 text-sm text-ink-700">
              <li>{t.doneTrial}</li>
              <li>{t.doneBusiness}</li>
              <li>{t.doneDocs}</li>
            </ul>
            <Button asChild>
              <Link href="/login">{t.goLogin}</Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-4 py-12">
      <div className="mb-6">
        <h1 className="font-display text-3xl font-bold text-ink-900">{t.title}</h1>
        <p className="mt-1 text-base text-ink-700">{t.intro}</p>
      </div>
      {params.error ? <StatusMessage tone="error">{t[`error_${params.error}` as keyof typeof t] ?? params.error}</StatusMessage> : null}
      <Card>
        <CardHeader>
          <CardTitle>{t.formTitle}</CardTitle>
          <CardDescription>{t.formIntro}</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={onboardingAction} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="centerName">{t.centerName}</Label>
              <Input id="centerName" name="centerName" required minLength={2} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ownerName">{t.ownerName}</Label>
              <Input id="ownerName" name="ownerName" required minLength={2} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ownerEmail">{t.email}</Label>
              <Input id="ownerEmail" name="ownerEmail" type="email" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ownerPassword">{t.password}</Label>
              <Input id="ownerPassword" name="ownerPassword" type="password" required minLength={8} />
              <p className="text-xs text-ink-500">{t.passwordHint}</p>
            </div>
            <Button type="submit">{t.submit}</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
