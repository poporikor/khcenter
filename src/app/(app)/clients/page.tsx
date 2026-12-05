import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requireSession } from "@/lib/auth";
import { listClients } from "@/lib/data";
import { ageFromBirthDate, CLIENT_STATUS_LABEL, formatBirthDate } from "@/lib/format";
import { canManageClients } from "@/lib/validation";

export const metadata = { title: "아동" };

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const session = await requireSession();
  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 50);
  const requestedPage = Number.parseInt(params.page ?? "1", 10) || 1;
  const result = await listClients(session, { q, page: requestedPage });
  const canManage = canManageClients(session.role);
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  const hrefFor = (page: number) => {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (page > 1) search.set("page", String(page));
    const value = search.toString();
    return value ? `/clients?${value}` : "/clients";
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">아동</h1>
          <p className="mt-1 text-base text-ink-700">
            {session.role === "guardian"
              ? "내 아이로 연결된 아동만 보입니다."
              : "아동 기록을 찾고, 담당 치료사와 보호자를 확인합니다."}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="neutral" className="tabular-nums">
            총 {result.total}명
          </Badge>
          {canManage ? (
            <Button asChild>
              <Link href="/clients/new">아동 등록</Link>
            </Button>
          ) : null}
        </div>
      </div>

      <Card>
        <CardHeader className="gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <CardTitle>아동 명단</CardTitle>
            <CardDescription>이름을 누르면 보호자와 최근 일지를 볼 수 있습니다.</CardDescription>
          </div>
          <form method="get" action="/clients" className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Input
              name="q"
              defaultValue={q}
              placeholder="아동 이름, 보호자 이름·연락처"
              aria-label="아동 검색"
              className="sm:w-64"
            />
            <Button type="submit" variant="outline" className="sm:w-auto">
              검색
            </Button>
            {q ? (
              <Button asChild variant="ghost">
                <Link href="/clients">전체 보기</Link>
              </Button>
            ) : null}
          </form>
        </CardHeader>
        <CardContent>
          {result.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-ivory-300 bg-ivory-100/60 px-4 py-12 text-center">
              <p className="text-base font-medium text-ink-900">
                {q ? "검색 결과가 없습니다." : "아직 등록된 아동이 없습니다."}
              </p>
              <p className="mt-1 text-sm text-ink-700">
                {q ? "다른 이름이나 연락처로 찾아보세요." : "아동을 등록하면 일정과 일지를 이어서 관리할 수 있습니다."}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {q ? (
                  <Button asChild variant="outline">
                    <Link href="/clients">전체 보기</Link>
                  </Button>
                ) : canManage ? (
                  <Button asChild>
                    <Link href="/clients/new">아동 등록</Link>
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-ivory-300 text-ink-700">
                      <th scope="col" className="px-3 py-3.5 font-semibold">이름</th>
                      <th scope="col" className="px-3 py-3.5 text-right font-semibold">생년월일</th>
                      <th scope="col" className="px-3 py-3.5 font-semibold">담당 치료사</th>
                      <th scope="col" className="px-3 py-3.5 font-semibold">보호자</th>
                      <th scope="col" className="px-3 py-3.5 text-right font-semibold">상태</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.items.map((client) => (
                      <tr key={client.id} className="border-b border-ivory-200 last:border-0 hover:bg-sage-25">
                        <td className="px-3 py-3">
                          <Link
                            href={`/clients/${client.id}`}
                            className="inline-flex min-h-11 items-center font-semibold text-ink-900 underline-offset-4 hover:underline"
                          >
                            {client.name}
                          </Link>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-ink-700">
                          {formatBirthDate(client.birthDate)}
                          <span className="ml-1 text-xs">만 {ageFromBirthDate(client.birthDate)}세</span>
                        </td>
                        <td className="px-3 py-3 text-ink-700">{client.therapistName ?? "미배정"}</td>
                        <td className="px-3 py-3 text-ink-700">
                          {client.guardianNames || "미연결"}
                          <span className="ml-1 text-xs tabular-nums">({client.guardianCount})</span>
                        </td>
                        <td className="px-3 py-3 text-right">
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
                {result.items.map((client) => (
                  <li key={client.id} className="py-4">
                    <div className="flex items-center justify-between gap-3">
                      <Link
                        href={`/clients/${client.id}`}
                        className="inline-flex min-h-11 items-center text-base font-semibold text-ink-900 underline-offset-4 hover:underline"
                      >
                        {client.name}
                      </Link>
                      <Badge variant={client.status === "active" ? "success" : "neutral"}>
                        {CLIENT_STATUS_LABEL[client.status] ?? client.status}
                      </Badge>
                    </div>
                    <div className="mt-1 flex items-end justify-between gap-3">
                      <div>
                        <p className="text-sm text-ink-700">
                          만 {ageFromBirthDate(client.birthDate)}세 · {client.therapistName ?? "미배정"}
                        </p>
                        <p className="mt-0.5 text-sm text-ink-700">
                          보호자 {client.guardianNames || "미연결"}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm tabular-nums text-ink-700">
                        {client.guardianCount}명
                      </span>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-ivory-200 pt-4 text-sm">
                <span className="text-ink-700">
                  페이지 {result.page} / {totalPages}
                </span>
                <div className="flex gap-2">
                  {result.page > 1 ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href={hrefFor(result.page - 1)}>이전</Link>
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" disabled>
                      이전
                    </Button>
                  )}
                  {result.page < totalPages ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href={hrefFor(result.page + 1)}>다음</Link>
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" disabled>
                      다음
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
