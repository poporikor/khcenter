import Link from "next/link";
import { AppointmentForm } from "../appointment-form";
import { createAppointment } from "../actions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireManager } from "@/lib/auth";
import { listClientOptions, listRoomOptions, listStaff } from "@/lib/data";
import { isDateOnly, kstTimeKey, kstTodayKey } from "@/lib/schedule";

export const metadata = { title: "일정 등록" };

function defaultStartTime() {
  const next = new Date(Date.now() + 30 * 60000);
  next.setUTCSeconds(0, 0);
  return kstTimeKey(next);
}

export default async function NewSchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const session = await requireManager();
  const params = await searchParams;
  const date = params.date && isDateOnly(params.date) ? params.date : kstTodayKey();
  const [staff, clients, rooms] = await Promise.all([
    listStaff(session),
    listClientOptions(session),
    listRoomOptions(session),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <Link
          href={`/schedule?view=week&date=${date}`}
          className="inline-flex min-h-11 items-center text-base font-semibold text-sage-600 underline underline-offset-4"
        >
          일정으로 돌아가기
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">일정 등록</h1>
        <p className="mt-1 text-base text-ink-700">
          단발 회기 또는 매주 반복 회기를 등록합니다. 치료사·치료실 시간이 겹치면 저장되지 않습니다.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">회기 정보</CardTitle>
          <CardDescription className="text-base">
            반복 등록은 같은 요일·시간으로 종료일까지 회기를 만듭니다.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AppointmentForm
            action={createAppointment}
            mode="create"
            staff={staff}
            clients={clients}
            rooms={rooms}
            initial={{
              clientId: "",
              clientName: "",
              staffId: "",
              room: "",
              date,
              startTime: defaultStartTime(),
              durationMinutes: 40,
              seriesId: null,
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
