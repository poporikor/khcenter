import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireManager } from "@/lib/auth";
import { getGuardian } from "@/lib/data";
import { updateGuardian } from "../../actions";
import { GuardianForm } from "../../guardian-form";

export const metadata = { title: "보호자 수정" };

export default async function EditGuardianPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireManager();
  const { id } = await params;
  const { saved } = await searchParams;
  const guardian = await getGuardian(session, id);
  if (!guardian) notFound();

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/clients"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline"
        >
          아동 목록
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">{guardian.name} 수정</h1>
        <p className="mt-1 text-sm text-ink-700">보호자 연락처와 관계를 수정합니다.</p>
      </div>

      {saved === "1" ? (
        <p role="status" className="rounded-lg bg-success-bg px-3 py-2 text-sm text-success-ink">
          저장했습니다.
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>보호자 정보</CardTitle>
          <CardDescription>연결된 아동의 목록과 역할은 아동 상세에서 확인합니다.</CardDescription>
        </CardHeader>
        <CardContent>
          <GuardianForm
            action={updateGuardian.bind(null, guardian.id)}
            initial={{
              name: guardian.name,
              relation: guardian.relation,
              phone: guardian.phone,
              email: guardian.email,
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
