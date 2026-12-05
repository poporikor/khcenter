import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireManager } from "@/lib/auth";
import { listStaff } from "@/lib/data";
import { createClient } from "../actions";
import { ClientForm } from "../client-form";

export const metadata = { title: "아동 등록" };

export default async function NewClientPage() {
  const session = await requireManager();
  const staff = await listStaff(session);

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/clients"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          아동 목록
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">아동 등록</h1>
        <p className="mt-1 text-base text-ink-700">
          이름과 생년월일을 등록한 뒤 담당 치료사와 보호자를 연결할 수 있습니다.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>기본 정보</CardTitle>
          <CardDescription>주민등록번호는 받지 않습니다.</CardDescription>
        </CardHeader>
        <CardContent>
          <ClientForm action={createClient} staff={staff} />
        </CardContent>
      </Card>
    </div>
  );
}
