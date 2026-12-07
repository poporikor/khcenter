import Link from "next/link";
import { notFound } from "next/navigation";
import { AppointmentList } from "@/components/appointment-list";
import { NoteStatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { getClientDetail } from "@/lib/data";
import {
  ageFromBirthDate,
  CLIENT_STATUS_LABEL,
  formatBirthDate,
  formatDateWithYear,
} from "@/lib/format";
import { GENDER_LABEL, RELATION_LABEL, canManageClients } from "@/lib/validation";

export const metadata = { title: "아동 상세" };

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  const client = await getClientDetail(session, id);
  if (!client) notFound();

  const canWriteNotes = session.role !== "guardian";
  const canManage = canManageClients(session.role);

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/clients"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          아동 목록
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl font-bold text-ink-900">{client.name}</h1>
          <Badge variant={client.status === "active" ? "success" : "neutral"}>
            {CLIENT_STATUS_LABEL[client.status] ?? client.status}
          </Badge>
          <span className="text-base text-ink-700">
            만 {ageFromBirthDate(client.birthDate)}세 · {formatBirthDate(client.birthDate)}
          </span>
          {canManage ? (
            <Button asChild variant="outline" className="w-full sm:ml-auto sm:w-auto">
              <Link href={`/clients/${client.id}/edit`}>수정</Link>
            </Button>
          ) : null}
          {session.role !== "guardian" ? (
            <Button asChild variant="outline" className="w-full sm:w-auto">
              <Link href={`/clients/${client.id}/voucher`}>바우처 잔여</Link>
            </Button>
          ) : null}
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link href={`/consent/${client.id}/privacy`}>동의서</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>기본 정보</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <dt className="text-ink-700">담당 치료사</dt>
              <dd className="font-medium text-ink-900">{client.therapistName ?? "미배정"}</dd>
              <dt className="text-ink-700">생년월일</dt>
              <dd className="font-medium tabular-nums text-ink-900">{formatBirthDate(client.birthDate)}</dd>
              <dt className="text-ink-700">성별</dt>
              <dd className="font-medium text-ink-900">
                {client.gender ? GENDER_LABEL[client.gender] ?? client.gender : "미기재"}
              </dd>
              <dt className="text-ink-700">유입 경로</dt>
              <dd className="font-medium text-ink-900">{client.referralSource ?? "미기재"}</dd>
              <dt className="text-ink-700">메모</dt>
              <dd className="col-span-2 whitespace-pre-wrap break-words font-medium text-ink-900">
                {client.memo ?? "없음"}
              </dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>보호자 연결</CardTitle>
            <CardDescription>아이와 연결된 보호자와 권한입니다.</CardDescription>
          </CardHeader>
          <CardContent>
            {client.guardians.length === 0 ? (
              <div className="rounded-xl border border-dashed border-ivory-300 bg-ivory-100/60 px-4 py-8 text-center">
                <p className="text-base text-ink-700">연결된 보호자가 없습니다.</p>
                {canManage ? (
                  <Button asChild variant="outline" size="sm" className="mt-4">
                    <Link href={`/clients/${client.id}/edit`}>보호자 연결하기</Link>
                  </Button>
                ) : null}
              </div>
            ) : (
              <ul className="divide-y divide-ivory-200">
                {client.guardians.map((guardian) => (
                  <li key={guardian.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink-900">{guardian.name}</span>
                      <Badge variant="neutral">{RELATION_LABEL[guardian.role] ?? guardian.role}</Badge>
                      {guardian.isPayer ? <Badge variant="default">결제</Badge> : null}
                      {guardian.isSigner ? <Badge variant="default">서명</Badge> : null}
                      {guardian.isNotifier ? <Badge variant="default">알림</Badge> : null}
                      {guardian.isLegalRep ? <Badge variant="default">법정대리인</Badge> : null}
                      {canManage ? (
                        <Link
                          href={`/guardians/${guardian.id}/edit`}
                          className="ml-auto inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline"
                        >
                          보호자 수정
                        </Link>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-ink-700">
                      {guardian.phone ?? "연락처 없음"} · 리포트 열람{" "}
                      {guardian.canViewReport ? "가능" : "제한"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>최근 일정</CardTitle>
          <CardDescription>최근 20건입니다.</CardDescription>
        </CardHeader>
        <CardContent>
          <AppointmentList items={client.appointments} canWriteNotes={canWriteNotes} />
        </CardContent>
      </Card>

      <Card>
          <CardHeader>
            <CardTitle>회기 일지</CardTitle>
            <CardDescription>저장할 때마다 이전 내용이 남습니다.</CardDescription>
          </CardHeader>
        <CardContent>
          {client.notes.length === 0 ? (
            <p className="py-10 text-center text-base text-ink-700">작성된 일지가 없습니다.</p>
          ) : (
            <ul className="divide-y divide-ivory-200">
              {client.notes.map((note) => (
                <li key={note.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-ink-900">
                        {formatDateWithYear(note.startAt)}
                      </span>
                      <Badge variant="neutral">v{note.version}</Badge>
                      <NoteStatusBadge status={note.status} />
                    </div>
                    {canWriteNotes ? (
                      <Link
                        href={`/notes/${note.appointmentId}`}
                        className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline"
                      >
                        일지 보기
                      </Link>
                    ) : null}
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-ink-700">{note.preview}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
