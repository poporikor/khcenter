import type { Metadata } from "next";
import Link from "next/link";
import { AppointmentForm } from "../appointment-form";
import { createAppointment } from "../actions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireManager } from "@/lib/auth";
import { listClientOptions, listRoomOptions, listStaff } from "@/lib/data";
import { getRequestMessages } from "@/lib/i18n/server";
import { isDateOnly, kstTimeKey, kstTodayKey } from "@/lib/schedule";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.schedule.newMeta };
}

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
  const { messages: m } = await getRequestMessages();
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
          {m.schedule.backToSchedule}
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">{m.schedule.newTitle}</h1>
        <p className="mt-1 text-base text-ink-700">{m.schedule.newIntro}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{m.schedule.sessionInfo}</CardTitle>
          <CardDescription className="text-base">{m.schedule.newDesc}</CardDescription>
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
