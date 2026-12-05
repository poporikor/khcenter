import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { listClients } from "@/lib/data";
import { ageFromBirthDate, CLIENT_STATUS_LABEL, formatBirthDate } from "@/lib/format";

export const metadata = { title: "아동" };

export default async function ClientsPage() {
  const session = await requireSession();
  const clients = await listClients(session);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink-900">아동</h1>
          <p className="mt-1 text-sm text-ink-700">
            {session.role === "guardian"
              ? "보호자로 연결된 아동만 표시됩니다."
              : "재원 아동과 담당 치료사, 보호자 연결을 확인합니다."}
          </p>
        </div>
        <Badge variant="neutral">총 {clients.length}명</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>재원 아동 명단</CardTitle>
          <CardDescription>행을 선택하면 보호자 연결과 최근 회기 일지를 볼 수 있습니다.</CardDescription>
        </CardHeader>
        <CardContent>
          {clients.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-700">표시할 아동이 없습니다.</p>
          ) : (
            <>
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="bg-sage-50 text-sage-700">
                      <th className="rounded-l-lg px-3 py-3 font-semibold">이름</th>
                      <th className="px-3 py-3 font-semibold">생년월일</th>
                      <th className="px-3 py-3 font-semibold">담당 치료사</th>
                      <th className="px-3 py-3 font-semibold">보호자</th>
                      <th className="rounded-r-lg px-3 py-3 font-semibold">상태</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clients.map((client) => (
                      <tr key={client.id} className="border-b border-ivory-200 last:border-0 hover:bg-sage-25">
                        <td className="px-3 py-3">
                          <Link
                            href={`/clients/${client.id}`}
                            className="font-semibold text-ink-900 underline-offset-4 hover:underline"
                          >
                            {client.name}
                          </Link>
                        </td>
                        <td className="px-3 py-3 text-ink-700">
                          {formatBirthDate(client.birthDate)}
                          <span className="ml-1 text-xs">만 {ageFromBirthDate(client.birthDate)}세</span>
                        </td>
                        <td className="px-3 py-3 text-ink-700">{client.therapistName ?? "미배정"}</td>
                        <td className="px-3 py-3 text-ink-700">
                          {client.guardianNames || "미연결"}
                          <span className="ml-1 text-xs">({client.guardianCount})</span>
                        </td>
                        <td className="px-3 py-3">
                          <Badge variant={client.status === "active" ? "success" : "neutral"}>
                            {CLIENT_STATUS_LABEL[client.status] ?? client.status}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="divide-y divide-ivory-200 sm:hidden">
                {clients.map((client) => (
                  <li key={client.id} className="py-4">
                    <div className="flex items-center justify-between gap-3">
                      <Link
                        href={`/clients/${client.id}`}
                        className="text-base font-semibold text-ink-900 underline-offset-4 hover:underline"
                      >
                        {client.name}
                      </Link>
                      <Badge variant={client.status === "active" ? "success" : "neutral"}>
                        {CLIENT_STATUS_LABEL[client.status] ?? client.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-ink-700">
                      만 {ageFromBirthDate(client.birthDate)}세 · {client.therapistName ?? "미배정"}
                    </p>
                    <p className="mt-0.5 text-sm text-ink-700">
                      보호자 {client.guardianNames || "미연결"}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
