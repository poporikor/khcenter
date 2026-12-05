"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager, requireSession } from "@/lib/auth";
import { withSession, type Db } from "@/lib/db";
import { kstDateKey } from "@/lib/format";
import {
  buildOccurrences,
  formatKstDateTime,
  validateScheduleInput,
  SCHEDULE_STATUS_VALUES,
  type Occurrence,
  type RepeatMode,
} from "@/lib/schedule";
import { isUuid, type FormState } from "@/lib/validation";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

class ScheduleConflictError extends Error {}

function scheduleErrorMessage(error: unknown) {
  if (error instanceof ScheduleConflictError) return error.message;
  const code = (error as { code?: string }).code;
  if (code === "23P01") return "치료사 또는 치료실 시간이 겹쳐 저장하지 못했습니다.";
  if (code === "23505") return "이미 같은 보강 일정이 있거나 중복된 일정입니다.";
  if (code === "23503") return "선택한 아동이나 치료사를 찾을 수 없습니다.";
  if (code === "42501") return "권한이 없습니다.";
  if (code === "23514") return "일정 값을 다시 확인해 주세요.";
  return "저장하지 못했습니다. 다시 시도해 주세요.";
}

function parseScheduleInput(formData: FormData) {
  const repeat: RepeatMode = text(formData, "repeat") === "weekly" ? "weekly" : "single";
  const weekdays = formData
    .getAll("weekdays")
    .map((value) => Number.parseInt(String(value), 10))
    .filter((value) => Number.isInteger(value));
  return {
    clientId: text(formData, "client_id"),
    staffId: text(formData, "staff_id"),
    room: text(formData, "room"),
    date: text(formData, "date"),
    startTime: text(formData, "start_time"),
    durationMinutes: Number.parseInt(text(formData, "duration"), 10),
    repeat,
    weekdays,
    until: text(formData, "until") || text(formData, "date"),
    makeupForId: text(formData, "makeup_for_id") || undefined,
  };
}

async function findConflict(
  db: Db,
  params: {
    tenantId: string;
    staffId: string;
    room: string;
    occurrences: Occurrence[];
    excludeIds: string[];
  },
) {
  for (const occurrence of params.occurrences) {
    const result = await db.query<{
      staff_clash: boolean;
      room_clash: boolean;
    }>(
      `SELECT
         (a.staff_id = $2) AS staff_clash,
         ($3 <> '' AND a.room IS NOT NULL AND lower(trim(a.room)) = lower(trim($3))) AS room_clash
       FROM appointments a
       WHERE a.tenant_id = $1
         AND a.status <> 'canceled'
         AND a.start_at < $5::timestamptz
         AND a.end_at > $4::timestamptz
         AND (
           a.staff_id = $2
           OR ($3 <> '' AND a.room IS NOT NULL AND lower(trim(a.room)) = lower(trim($3)))
         )
         AND NOT (a.id = ANY($6::uuid[]))
       ORDER BY (a.staff_id = $2) DESC
       LIMIT 1`,
      [
        params.tenantId,
        params.staffId,
        params.room,
        occurrence.startAt.toISOString(),
        occurrence.endAt.toISOString(),
        params.excludeIds,
      ],
    );
    const row = result.rows[0];
    if (!row) continue;
    const when = formatKstDateTime(occurrence.startAt);
    if (row.staff_clash) {
      return `선택한 치료사는 ${when}에 이미 다른 회기가 있습니다.`;
    }
    return `선택한 치료실(${params.room})은 ${when}에 이미 사용 중입니다.`;
  }
  return null;
}

async function loadAppointment(db: Db, tenantId: string, appointmentId: string) {
  const result = await db.query<{
    id: string;
    client_id: string;
    staff_id: string;
    room: string | null;
    start_at: Date;
    end_at: Date;
    kind: string;
    status: string;
    series_id: string | null;
  }>(
    `SELECT id, client_id, staff_id, room, start_at, end_at, kind, status, series_id
     FROM appointments
     WHERE id = $1 AND tenant_id = $2`,
    [appointmentId, tenantId],
  );
  return result.rows[0] ?? null;
}

export async function createAppointment(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  const input = parseScheduleInput(formData);
  const errors = validateScheduleInput(input);
  if (Object.keys(errors).length > 0) return { errors };

  const occurrences = buildOccurrences(input);
  if (occurrences.length === 0) {
    return { errors: { weekdays: "선택한 요일에 해당하는 회기가 없습니다." } };
  }

  const seriesId = input.repeat === "weekly" ? randomUUID() : null;
  const kind = input.repeat === "weekly" ? "regular" : "single";
  const recurrenceRule =
    input.repeat === "weekly"
      ? JSON.stringify({ frequency: "weekly", weekdays: input.weekdays, until: input.until })
      : null;

  try {
    await withSession(session, async (db) => {
      const conflict = await findConflict(db, {
        tenantId: session.tenantId,
        staffId: input.staffId,
        room: input.room,
        occurrences,
        excludeIds: [],
      });
      if (conflict) throw new ScheduleConflictError(conflict);

      for (const occurrence of occurrences) {
        await db.query(
          `INSERT INTO appointments
             (tenant_id, client_id, staff_id, room, start_at, end_at, kind, status,
              series_id, recurrence_rule)
           VALUES ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, $7, 'scheduled',
                   $8, $9::jsonb)`,
          [
            session.tenantId,
            input.clientId,
            input.staffId,
            input.room || null,
            occurrence.startAt.toISOString(),
            occurrence.endAt.toISOString(),
            kind,
            seriesId,
            recurrenceRule,
          ],
        );
      }
    });
  } catch (error) {
    return { errors: { form: scheduleErrorMessage(error) } };
  }

  revalidatePath("/");
  revalidatePath("/schedule");
  redirect(
    `/schedule?view=week&date=${occurrences[0].date}&saved=${
      input.repeat === "weekly" ? "series" : "created"
    }`,
  );
}

export async function updateAppointment(
  appointmentId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  if (!isUuid(appointmentId)) return { errors: { form: "일정을 찾을 수 없습니다." } };

  const input = parseScheduleInput(formData);
  const errors = validateScheduleInput(input);
  if (Object.keys(errors).length > 0) return { errors };
  const scope = text(formData, "scope") === "future" ? "future" : "one";
  const occurrences = buildOccurrences(input);

  try {
    await withSession(session, async (db) => {
      const current = await loadAppointment(db, session.tenantId, appointmentId);
      if (!current) throw new ScheduleConflictError("일정을 찾을 수 없습니다.");

      if (scope === "future" && current.series_id) {
        const future = await db.query<{ id: string; start_at: Date }>(
          `SELECT id, start_at
           FROM appointments
           WHERE tenant_id = $1 AND series_id = $2 AND start_at >= $3::timestamptz
           ORDER BY start_at`,
          [session.tenantId, current.series_id, current.start_at.toISOString()],
        );
        const seriesOccurrences = future.rows.map((row) => {
          const date = kstDateKey(row.start_at);
          const startAt = new Date(`${date}T${input.startTime}:00+09:00`);
          return {
            date,
            startAt,
            endAt: new Date(startAt.getTime() + input.durationMinutes * 60000),
          };
        });
        if (seriesOccurrences.length === 0) {
          throw new ScheduleConflictError("수정할 반복 회기를 찾을 수 없습니다.");
        }
        const conflict = await findConflict(db, {
          tenantId: session.tenantId,
          staffId: input.staffId,
          room: input.room,
          occurrences: seriesOccurrences,
          excludeIds: future.rows.map((row) => row.id),
        });
        if (conflict) throw new ScheduleConflictError(conflict);

        for (let i = 0; i < future.rows.length; i += 1) {
          const occurrence = seriesOccurrences[i];
          await db.query(
            `UPDATE appointments
             SET staff_id = $1, room = $2, start_at = $3::timestamptz, end_at = $4::timestamptz
             WHERE id = $5 AND tenant_id = $6`,
            [
              input.staffId,
              input.room || null,
              occurrence.startAt.toISOString(),
              occurrence.endAt.toISOString(),
              future.rows[i].id,
              session.tenantId,
            ],
          );
        }
      } else {
        const occurrence = occurrences[0];
        if (!occurrence) throw new ScheduleConflictError("날짜와 시각을 확인해 주세요.");
        const conflict = await findConflict(db, {
          tenantId: session.tenantId,
          staffId: input.staffId,
          room: input.room,
          occurrences: [occurrence],
          excludeIds: [appointmentId],
        });
        if (conflict) throw new ScheduleConflictError(conflict);

        const detach = Boolean(current.series_id);
        await db.query(
          `UPDATE appointments
           SET client_id = $1, staff_id = $2, room = $3,
               start_at = $4::timestamptz, end_at = $5::timestamptz,
               series_id = CASE WHEN $6::boolean THEN NULL ELSE series_id END,
               recurrence_rule = CASE WHEN $6::boolean THEN NULL ELSE recurrence_rule END,
               kind = CASE
                 WHEN kind = 'makeup' THEN 'makeup'
                 WHEN $6::boolean THEN 'single'
                 ELSE kind
               END
           WHERE id = $7 AND tenant_id = $8`,
          [
            input.clientId,
            input.staffId,
            input.room || null,
            occurrence.startAt.toISOString(),
            occurrence.endAt.toISOString(),
            detach,
            appointmentId,
            session.tenantId,
          ],
        );
      }
    });
  } catch (error) {
    return { errors: { form: scheduleErrorMessage(error) } };
  }

  revalidatePath("/");
  revalidatePath("/schedule");
  redirect(`/schedule/${appointmentId}/edit?saved=1`);
}

export async function cancelAppointment(appointmentId: string, formData: FormData) {
  const session = await requireManager();
  if (!isUuid(appointmentId)) redirect("/schedule?error=notfound");
  const scope = text(formData, "scope") === "future" ? "future" : "one";

  let date: string;
  try {
    date = await withSession(session, async (db) => {
      const current = await loadAppointment(db, session.tenantId, appointmentId);
      if (!current) throw new Error("not found");
      if (scope === "future" && current.series_id) {
        await db.query(
          `UPDATE appointments SET status = 'canceled'
           WHERE tenant_id = $1 AND series_id = $2 AND start_at >= $3::timestamptz`,
          [session.tenantId, current.series_id, current.start_at.toISOString()],
        );
      } else {
        await db.query(
          "UPDATE appointments SET status = 'canceled' WHERE id = $1 AND tenant_id = $2",
          [appointmentId, session.tenantId],
        );
      }
      return kstDateKey(current.start_at);
    });
  } catch {
    redirect("/schedule?error=cancel");
  }

  revalidatePath("/");
  revalidatePath("/schedule");
  redirect(`/schedule?view=week&date=${date}&saved=canceled`);
}

export async function setAttendance(appointmentId: string, formData: FormData) {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/");

  const status = text(formData, "status");
  if (!SCHEDULE_STATUS_VALUES.has(status)) redirect("/schedule?error=status");
  if (!isUuid(appointmentId)) redirect("/schedule?error=notfound");

  let date: string;
  try {
    date = await withSession(session, async (db) => {
      const current = await db.query<{ start_at: Date }>(
        "SELECT start_at FROM appointments WHERE id = $1 AND tenant_id = $2",
        [appointmentId, session.tenantId],
      );
      if (!current.rows[0]) throw new Error("not found");
      const result = await db.query(
        `UPDATE appointments SET status = $1::appointment_status
         WHERE id = $2 AND tenant_id = $3
         RETURNING id`,
        [status, appointmentId, session.tenantId],
      );
      if (!result.rowCount) throw new Error("forbidden");
      return kstDateKey(current.rows[0].start_at);
    });
  } catch {
    redirect("/schedule?error=attendance");
  }

  revalidatePath("/");
  revalidatePath("/schedule");
  redirect(`/schedule?view=week&date=${date}&saved=attendance`);
}

export async function createMakeup(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireManager();
  const input = parseScheduleInput(formData);
  const errors = validateScheduleInput(input);
  if (Object.keys(errors).length > 0) return { errors };
  if (!input.makeupForId) return { errors: { form: "보강할 원래 회기를 찾을 수 없습니다." } };

  const occurrence = buildOccurrences({ ...input, repeat: "single" })[0];
  if (!occurrence) return { errors: { form: "날짜와 시각을 확인해 주세요." } };

  try {
    await withSession(session, async (db) => {
      const source = await loadAppointment(db, session.tenantId, input.makeupForId!);
      if (!source) throw new ScheduleConflictError("보강할 원래 회기를 찾을 수 없습니다.");
      if (source.status !== "no_show" && source.status !== "canceled") {
        throw new ScheduleConflictError("결석하거나 취소된 회기만 보강할 수 있습니다.");
      }
      const conflict = await findConflict(db, {
        tenantId: session.tenantId,
        staffId: input.staffId,
        room: input.room,
        occurrences: [occurrence],
        excludeIds: [],
      });
      if (conflict) throw new ScheduleConflictError(conflict);

      await db.query(
        `INSERT INTO appointments
           (tenant_id, client_id, staff_id, room, start_at, end_at, kind, status,
            makeup_for_id)
         VALUES ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, 'makeup', 'scheduled', $7)`,
        [
          session.tenantId,
          source.client_id,
          input.staffId,
          input.room || null,
          occurrence.startAt.toISOString(),
          occurrence.endAt.toISOString(),
          source.id,
        ],
      );
    });
  } catch (error) {
    return { errors: { form: scheduleErrorMessage(error) } };
  }

  revalidatePath("/");
  revalidatePath("/schedule");
  redirect(`/schedule?view=week&date=${occurrence.date}&saved=makeup`);
}
