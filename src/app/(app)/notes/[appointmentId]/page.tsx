import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { saveNote } from "./actions";
import { AppointmentStatusBadge, NoteStatusBadge } from "@/components/status-badge";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { requireSession } from "@/lib/auth";
import { getNoteDetail } from "@/lib/data";
import { formatDateWithYear, formatTime } from "@/lib/format";
import { EMPTY_NOTE_CONTENT, NOTE_CONTENT_FIELDS } from "@/lib/notes";

export const metadata = { title: "회기 일지" };

const TEXTAREA_CLASS =
  "w-full rounded-lg border border-line bg-white px-3 py-3 text-base leading-relaxed text-ink-900 placeholder:text-ink-500 focus-visible:border-sage-600 focus-visible:bg-sage-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ivory";

export default async function NotePage({
  params,
  searchParams,
}: {
  params: Promise<{ appointmentId: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/");

  const { appointmentId } = await params;
  const { saved } = await searchParams;
  const detail = await getNoteDetail(session, appointmentId);
  if (!detail) notFound();

  const content = detail.note?.content ?? EMPTY_NOTE_CONTENT;

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          오늘 할 일
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold text-ink-900 sm:text-3xl">
            {detail.appointment.clientName} 회기 일지
          </h1>
          <AppointmentStatusBadge status={detail.appointment.status} />
          {detail.note ? <NoteStatusBadge status={detail.note.status} /> : <Badge variant="warning"><span aria-hidden>!</span>미작성</Badge>}
        </div>
        <p className="mt-1 text-base text-ink-700">
          {formatDateWithYear(detail.appointment.startAt)} {formatTime(detail.appointment.startAt)} ·{" "}
          {detail.appointment.therapistName}
          {detail.appointment.room ? ` · ${detail.appointment.room}` : ""}
        </p>
      </div>

      {saved === "1" ? <StatusMessage tone="success">일지를 저장했습니다.</StatusMessage> : null}

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>일지 작성</CardTitle>
            <CardDescription>
              여섯 칸을 채우고 저장하세요. 저장할 때마다 이전 내용이 남습니다.
              {detail.note ? ` 현재 v${detail.note.version}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={saveNote.bind(null, detail.appointment.id)} className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                {NOTE_CONTENT_FIELDS.map((field) => (
                  <div key={field.key} className="space-y-2">
                    <Label htmlFor={field.key}>{field.label}</Label>
                    <textarea
                      id={field.key}
                      name={field.key}
                      rows={field.rows}
                      defaultValue={content[field.key]}
                      placeholder={field.placeholder}
                      className={TEXTAREA_CLASS}
                    />
                  </div>
                ))}
              </div>
              <p className="text-sm text-ink-700">
                저장하면 승인으로 기록되고, 미작성 목록에서 빠집니다.
              </p>
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <Button type="submit" name="status" value="approved" className="w-full sm:w-auto">
                  저장
                </Button>
                <details className="w-full sm:w-auto">
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-sage-700 underline underline-offset-4">
                    다른 상태로 저장
                  </summary>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <Button type="submit" name="status" value="review" variant="subtle" className="w-full sm:w-auto">
                      검토로 저장
                    </Button>
                    <Button type="submit" name="status" value="draft" variant="outline" className="w-full sm:w-auto">
                      초안으로 저장
                    </Button>
                  </div>
                </details>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>수정 이력</CardTitle>
            <CardDescription>이전 내용은 읽기만 할 수 있습니다.</CardDescription>
          </CardHeader>
          <CardContent>
            {detail.history.length === 0 ? (
              <p className="py-10 text-center text-base text-ink-700">아직 이전 버전이 없습니다.</p>
            ) : (
              <ol className="space-y-3">
                {detail.history.map((revision, index) => (
                  <li key={revision.version}>
                    <details
                      open={index === 0}
                      className="rounded-lg border border-ivory-300 bg-ivory-100 p-3"
                    >
                      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink-900">v{revision.version}</span>
                        <span className="flex items-center gap-2">
                          <span className="text-xs text-ink-700">
                            {formatDateWithYear(revision.createdAt)}
                          </span>
                          <NoteStatusBadge status={revision.status} />
                        </span>
                      </summary>
                      <dl className="mt-3 space-y-2">
                        {NOTE_CONTENT_FIELDS.map((field) => (
                          <div key={field.key}>
                            <dt className="text-xs font-semibold text-ink-700">{field.label}</dt>
                            <dd className="whitespace-pre-wrap text-sm text-ink-900">
                              {revision.content[field.key] || "—"}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
