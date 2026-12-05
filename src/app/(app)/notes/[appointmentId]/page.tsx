import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { saveNote } from "./actions";
import { AppointmentStatusBadge, NoteStatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { requireSession } from "@/lib/auth";
import { getNoteDetail } from "@/lib/data";
import { formatDateWithYear, formatTime } from "@/lib/format";

export const metadata = { title: "회기 일지" };

export default async function NotePage({
  params,
  searchParams,
}: {
  params: Promise<{ appointmentId: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/");

  const { appointmentId } = await params;
  const { saved, error } = await searchParams;
  const detail = await getNoteDetail(session, appointmentId);
  if (!detail) notFound();

  const message =
    saved === "1"
      ? "일지를 저장했습니다."
      : error === "empty"
        ? "일지 내용을 입력해 주세요."
        : error === "long"
          ? "일지는 20,000자까지 저장할 수 있습니다."
          : null;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-sm font-semibold text-sage-600 underline">
          대시보드
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold text-ink-900">
            {detail.appointment.clientName} 회기 일지
          </h1>
          <AppointmentStatusBadge status={detail.appointment.status} />
          {detail.note ? <NoteStatusBadge status={detail.note.status} /> : <Badge variant="warning"><span aria-hidden>!</span>미작성</Badge>}
        </div>
        <p className="mt-1 text-sm text-ink-700">
          {formatDateWithYear(detail.appointment.startAt)} {formatTime(detail.appointment.startAt)} ·{" "}
          {detail.appointment.therapistName}
          {detail.appointment.room ? ` · ${detail.appointment.room}` : ""}
        </p>
      </div>

      {message ? (
        <p
          role="status"
          className={`rounded-lg px-3 py-2 text-sm ${
            saved === "1" ? "bg-success-bg text-success-ink" : "bg-danger-bg text-danger-ink"
          }`}
        >
          {message}
        </p>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>일지 작성</CardTitle>
            <CardDescription>
              저장할 때마다 이전 내용이 버전으로 보존됩니다.
              {detail.note ? ` 현재 v${detail.note.version}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={saveNote.bind(null, detail.appointment.id)} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="content">회기 내용</Label>
                <textarea
                  id="content"
                  name="content"
                  rows={14}
                  maxLength={20000}
                  required
                  defaultValue={detail.note?.content ?? ""}
                  placeholder="목표, 활동, 아동 반응, 평가, 다음 계획 순서로 적어 주세요."
                  className="w-full rounded-lg border border-line bg-white px-3 py-3 text-base leading-relaxed text-ink-900 placeholder:text-ink-500 focus-visible:border-sage-600 focus-visible:bg-sage-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ivory"
                />
                <p className="text-xs text-ink-700">
                  승인하면 대시보드 미작성 목록에서 빠집니다. 최대 20,000자.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Button type="submit" name="status" value="approved">
                  승인하고 저장
                </Button>
                <Button type="submit" name="status" value="draft" variant="outline">
                  초안으로 저장
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>수정 이력</CardTitle>
            <CardDescription>이전 버전은 읽기 전용으로 보관됩니다.</CardDescription>
          </CardHeader>
          <CardContent>
            {detail.history.length === 0 ? (
              <p className="py-6 text-center text-sm text-ink-700">아직 이전 버전이 없습니다.</p>
            ) : (
              <ol className="space-y-3">
                {detail.history.map((revision) => (
                  <li key={revision.version} className="rounded-lg border border-ivory-300 bg-ivory-100 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink-900">v{revision.version}</span>
                      <NoteStatusBadge status={revision.status} />
                    </div>
                    <p className="mt-1 text-xs text-ink-700">{formatDateWithYear(revision.createdAt)}</p>
                    <p className="mt-2 line-clamp-3 text-sm text-ink-700">{revision.content}</p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="text-xs text-ink-700">
        일지 열람·수정은 감사로그 대상입니다. 감사로그 테이블은 다음 마일스톤입니다.
      </p>
    </div>
  );
}
