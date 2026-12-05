import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireManager } from "@/lib/auth";
import { isUuid } from "@/lib/validation";
import { createGuardian } from "../actions";
import { GuardianForm } from "../guardian-form";

export const metadata = { title: "보호자 등록" };

export default async function NewGuardianPage({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string }>;
}) {
  await requireManager();
  const { clientId } = await searchParams;
  const safeClientId = clientId && isUuid(clientId) ? clientId : undefined;

  return (
    <div className="space-y-8">
      <div>
        <Link
          href={safeClientId ? `/clients/${safeClientId}/edit` : "/clients"}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          {safeClientId ? "아동 수정으로 돌아가기" : "아동 목록"}
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">보호자 등록</h1>
        <p className="mt-1 text-base text-ink-700">
          보호자를 먼저 등록한 뒤 아동 수정 화면에서 연결과 역할을 정합니다.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>보호자 정보</CardTitle>
          <CardDescription>이름과 연락처만으로 등록합니다.</CardDescription>
        </CardHeader>
        <CardContent>
          <GuardianForm action={createGuardian} clientId={safeClientId} />
        </CardContent>
      </Card>
    </div>
  );
}
