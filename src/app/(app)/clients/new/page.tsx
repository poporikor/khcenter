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
    <div className="space-y-6">
      <div>
        <Link href="/clients" className="text-sm font-semibold text-sage-600 underline">
          아동 목록
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-ink-900">아동 등록</h1>
        <p className="mt-1 text-sm text-ink-700">
          이름·생년월일·담당 치료사를 등록한 뒤 보호자를 연결할 수 있습니다.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>기본 정보</CardTitle>
          <CardDescription>주민등록번호와 고유식별정보는 받지 않습니다.</CardDescription>
        </CardHeader>
        <CardContent>
          <ClientForm action={createClient} staff={staff} />
        </CardContent>
      </Card>
    </div>
  );
}
