import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { saveNote } from "./actions";
import { NoteForm } from "./note-form";
import { VoiceMemo } from "./voice-memo";
import { AppointmentStatusBadge, NoteStatusBadge } from "@/components/status-badge";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { getNoteDetail, listAudioAssets, listVoiceDrafts } from "@/lib/data";
import { formatDateWithYear, formatTime } from "@/lib/format";
import { EMPTY_NOTE_CONTENT, NOTE_TEXT_FIELDS } from "@/lib/notes";
import { listServiceAreas } from "@/lib/services";

export const metadata = { title: "회기 일지" };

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
  const [detail, areas, drafts, audios] = await Promise.all([
    getNoteDetail(session, appointmentId),
    listServiceAreas(session),
    listVoiceDrafts(session, appointmentId),
    listAudioAssets(session, appointmentId),
  ]);
  if (!detail) notFound();

  const content = detail.note?.content ?? EMPTY_NOTE_CONTENT;
  const areaLabel = (code: string) =>
    areas.find((area) => area.code === code)?.label ?? code;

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

      {detail.note?.status === "approved" ? (
        <Link
          href={`/notes/${detail.appointment.id}/print`}
          className="inline-flex min-h-11 items-center text-base font-semibold text-sage-600 underline underline-offset-4"
        >
          인쇄용 서식 보기
        </Link>
      ) : null}

      <VoiceMemo appointmentId={detail.appointment.id} drafts={drafts} />

      {audios.length > 0 ? (
        <section aria-labelledby="audio-title" className="space-y-3 rounded-2xl border border-ivory-300 bg-white p-4 sm:p-6">
          <h2 id="audio-title" className="font-display text-xl font-bold text-ink-900">보관한 음성 파일</h2>
          <p className="text-base text-ink-700">담당 치료사·원장·실장만 들을 수 있어요. 보관 기간이 지나면 지워집니다.</p>
          <ul className="space-y-3">
            {audios.map((audio) => (
              <li key={audio.id} className="rounded-lg border border-ivory-300 bg-ivory-100 p-3">
                <p className="text-base text-ink-700">
                  {formatDateWithYear(audio.createdAt)} {formatTime(audio.createdAt)} · {audio.source === "upload" ? "올린 파일" : "녹음"}
                  {audio.durationSec != null ? ` · ${audio.durationSec}초` : ""} · {formatDateWithYear(audio.expiresAt)}까지 보관
                </p>
                <audio controls preload="none" className="mt-2 w-full" src={`/api/notes/${detail.appointment.id}/audio/${audio.id}`} aria-label="보관한 음성 파일 재생" />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>일지 작성</CardTitle>
            <CardDescription>
              영역을 고르고 내용을 채운 뒤 저장하세요. 저장할 때마다 이전 내용이 남습니다.
              {detail.note ? ` 현재 v${detail.note.version}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <NoteForm
              action={saveNote.bind(null, detail.appointment.id)}
              content={content}
              areas={areas}
            />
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
                        <div>
                          <dt className="text-xs font-semibold text-ink-700">영역</dt>
                          <dd className="whitespace-pre-wrap text-sm text-ink-900">
                            {revision.content.domain
                              ? `${areaLabel(revision.content.domain)}${
                                  revision.content.domain === "other" &&
                                  revision.content.domain_memo
                                    ? ` (${revision.content.domain_memo})`
                                    : ""
                                }`
                              : "—"}
                          </dd>
                        </div>
                        {NOTE_TEXT_FIELDS.map((field) => (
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
