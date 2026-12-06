import Link from "next/link";
import { notFound } from "next/navigation";
import { AppointmentForm } from "../../appointment-form";
import { cancelAppointment, updateAppointment } from "../../actions";
import { AppointmentStatusBadge, NoteStatusBadge } from "@/components/status-badge";
import { StatusMessage } from "@/components/status-message";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireManager } from "@/lib/auth";
import { getAppointmentById, getSeriesScopeCounts, listRoomOptions, listStaff } from "@/lib/data";
import { formatTime, kstDateKey } from "@/lib/format";
import { kstTimeKey } from "@/lib/schedule";
import { isUuid } from "@/lib/validation";

export const metadata = { title: "일정 수정" };

export default async function EditSchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireManager();
  const { id } = await params;
  const { saved } = await searchParams;
  if (!isUuid(id)) notFound();

  const appointment = await getAppointmentById(session, id);
  if (!appointment) notFound();

  const [staff, rooms, scopeCounts] = await Promise.all([
    listStaff(session),
    listRoomOptions(session),
    appointment.seriesId ? getSeriesScopeCounts(session, id) : undefined,
  ]);
  const durationMinutes = Math.max(
    10,
    Math.round((appointment.endAt.getTime() - appointment.startAt.getTime()) / 60000),
  );
  const canMakeup =
    appointment.status === "no_show" || appointment.status === "canceled";

  return (
    <div className="space-y-8">
      <div>
        <Link
          href={`/schedule?view=week&date=${kstDateKey(appointment.startAt)}`}
          className="inline-flex min-h-11 items-center text-base font-semibold text-sage-600 underline underline-offset-4"
        >
          일정으로 돌아가기
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">일정 수정</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-base text-ink-700">
          {appointment.clientName} · {kstDateKey(appointment.startAt)} {formatTime(appointment.startAt)}
          <AppointmentStatusBadge status={appointment.status} />
          {appointment.kind === "makeup" ? (
            <Badge variant="info">
              <span aria-hidden>↻</span>보강
            </Badge>
          ) : null}
          {appointment.seriesId ? <Badge variant="neutral">주 반복</Badge> : null}
          {appointment.noteStatus ? <NoteStatusBadge status={appointment.noteStatus} /> : null}
        </p>
      </div>

      {saved === "1" ? <StatusMessage tone="success">일정을 저장했습니다.</StatusMessage> : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">회기 정보</CardTitle>
          <CardDescription className="text-base">
            시간·치료사·치료실을 바꾸면 저장 전에 겹침을 확인합니다.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AppointmentForm
            action={updateAppointment.bind(null, appointment.id)}
            mode="edit"
            staff={staff}
            rooms={rooms}
            initial={{
              clientId: appointment.clientId,
              clientName: appointment.clientName,
              staffId: appointment.staffId,
              room: appointment.room ?? "",
              date: kstDateKey(appointment.startAt),
              startTime: kstTimeKey(appointment.startAt),
              durationMinutes,
              seriesId: appointment.seriesId,
              scopeCounts,
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">일정 취소</CardTitle>
          <CardDescription className="text-base">
            취소한 회기는 출결 기록은 남지만 시간표 자리는 비워집니다. 보강은 취소·결석 회기에서 만들 수 있습니다.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <form id="cancel-one" action={cancelAppointment.bind(null, appointment.id)}>
            <input type="hidden" name="scope" value="one" />
            <ConfirmSubmit
              variant="destructive"
              message="이 회기를 취소할까요? 취소한 회기는 보강 일정을 만들 수 있습니다."
            >
              이 회기 취소
            </ConfirmSubmit>
          </form>
          {appointment.seriesId ? (
            <form id="cancel-future" action={cancelAppointment.bind(null, appointment.id)}>
              <input type="hidden" name="scope" value="future" />
              <ConfirmSubmit
                variant="outline"
                message="이 회기부터 예정된 반복 회기를 모두 취소할까요? 이미 완료·결석 처리된 회기는 그대로 남습니다."
              >
                이 회기부터 전체 취소
              </ConfirmSubmit>
            </form>
          ) : null}
          {canMakeup ? (
            <Link
              href={`/schedule/makeup?from=${appointment.id}`}
              className="inline-flex min-h-12 items-center rounded-full bg-sage-100 px-6 text-base font-medium text-sage-700 hover:bg-sage-200"
            >
              보강 일정 만들기
            </Link>
          ) : null}
          <Link
            href={`/notes/${appointment.id}`}
            className="inline-flex min-h-12 items-center rounded-full border border-line bg-white px-6 text-base font-medium text-sage-700 hover:bg-sage-50"
          >
            {appointment.noteId ? "일지 보기" : "일지 작성"}
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
