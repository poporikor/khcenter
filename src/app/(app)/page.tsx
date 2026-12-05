import Link from "next/link";
import { AppointmentList } from "@/components/appointment-list";
import { NoteStatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession, ROLE_LABEL } from "@/lib/auth";
import {
  countActiveClients,
  getMissingNotes,
  getTodayAppointments,
  listClients,
  type ClientSummary,
} from "@/lib/data";
import { formatDateWithYear, formatTime } from "@/lib/format";

export const metadata = { title: "대시보드" };

function Stat({
  label,
  value,
  hint,
  tone = "sage",
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "sage" | "info" | "warning";
}) {
  const toneClass = {
    sage: "bg-sage-50",
    info: "bg-info-bg",
    warning: "bg-warning-bg",
  }[tone];

  return (
    <div className={`rounded-xl border border-ivory-300 ${toneClass} p-4`}>
      <p className="text-sm font-medium text-ink-700">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums text-ink-900">{value}</p>
      {hint ? <p className="mt-1 text-xs text-ink-700">{hint}</p> : null}
    </div>
  );
}

function ChildrenCard({ clients }: { clients: ClientSummary[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>연결된 아동</CardTitle>
        <CardDescription>보호자로 연결되어 열람할 수 있는 아동만 보입니다.</CardDescription>
      </CardHeader>
      <CardContent>
        {clients.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-700">연결된 아동이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-ivory-200">
            {clients.map((client) => (
              <li key={client.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <Link href={`/clients/${client.id}`} className="font-semibold text-ink-900 underline-offset-4 hover:underline">
                    {client.name}
                  </Link>
                  <p className="text-sm text-ink-700">{client.therapistName ?? "담당 미배정"}</p>
                </div>
                <Badge variant="neutral">연결 {client.guardianCount}</Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default async function DashboardPage() {
  const session = await requireSession();
  const isGuardian = session.role === "guardian";

  const [today, missing, clientCount] = await Promise.all([
    getTodayAppointments(session),
    getMissingNotes(session),
    countActiveClients(session),
  ]);
  const clients = isGuardian ? (await listClients(session, { pageSize: 200 })).items : [];

  const done = today.filter((item) => item.status === "done").length;
  const scheduled = today.filter((item) => item.status === "scheduled").length;
  const progress = today.length === 0 ? 0 : Math.round((done / today.length) * 100);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-ink-700">{formatDateWithYear(new Date())}</p>
        <h1 className="text-2xl font-semibold text-ink-900">오늘 할 일</h1>
        <p className="text-sm text-ink-700">
          {session.name} {ROLE_LABEL[session.role]}으로 로그인했습니다.
        </p>
      </div>

      <div className={`grid gap-3 ${isGuardian ? "grid-cols-2 lg:grid-cols-3" : "grid-cols-2 lg:grid-cols-4"}`}>
        <Stat label={isGuardian ? "연결 아동" : "이용 아동"} value={clientCount} />
        <Stat label="오늘 일정" value={today.length} hint={`예정 ${scheduled}건`} tone="info" />
        <Stat label="오늘 완료" value={done} hint={`진행률 ${progress}%`} />
        {isGuardian ? null : (
          <Stat label="미작성 일지" value={missing.length} hint="최근 14일" tone="warning" />
        )}
      </div>

      {!isGuardian && today.length > 0 ? (
        <div className="rounded-xl border border-ivory-300 bg-white p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-ink-900">오늘 회기 진행률</span>
            <span className="tabular-nums text-ink-700">
              {done}/{today.length}
            </span>
          </div>
          <div
            className="mt-2 h-2 overflow-hidden rounded-full bg-sage-100"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-label="오늘 회기 진행률"
          >
            <div className="h-full rounded-full bg-sage-500" style={{ width: `${progress}%` }} />
          </div>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-4">
            <div>
              <CardTitle>오늘 일정</CardTitle>
              <CardDescription>회기 후 일지를 바로 작성하세요.</CardDescription>
            </div>
            <Link href="/schedule" className="shrink-0 text-sm font-semibold text-sage-600 underline">
              이번 주
            </Link>
          </CardHeader>
          <CardContent>
            <AppointmentList
              items={today}
              canWriteNotes={!isGuardian}
              emptyMessage="오늘 예정된 회기가 없습니다."
            />
          </CardContent>
        </Card>

        <div className="space-y-5">
          {isGuardian ? (
            <ChildrenCard clients={clients} />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>미작성 일지</CardTitle>
                <CardDescription>최근 14일, 승인되지 않은 회기입니다.</CardDescription>
              </CardHeader>
              <CardContent>
                {missing.length === 0 ? (
                  <p className="py-6 text-center text-sm text-ink-700">밀린 일지가 없습니다.</p>
                ) : (
                  <ul className="divide-y divide-ivory-200">
                    {missing.map((item) => (
                      <li key={item.id} className="py-3">
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            href={`/notes/${item.id}`}
                            className="font-semibold text-ink-900 underline-offset-4 hover:underline"
                          >
                            {item.clientName}
                          </Link>
                          {item.noteStatus ? (
                            <NoteStatusBadge status={item.noteStatus} />
                          ) : (
                            <Badge variant="warning">
                              <span aria-hidden>!</span>미작성
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 text-sm text-ink-700">
                          {item.therapistName} · {formatDateWithYear(item.startAt)} {formatTime(item.startAt)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
