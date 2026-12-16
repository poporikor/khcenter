"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager, requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { evaluateScheduleGuardsInTx } from "@/lib/audit-package";
import { withSession, type Db } from "@/lib/db";
import { kstDateKey } from "@/lib/format";
import { formatMessage, type Messages } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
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

function scheduleErrorMessage(m: Messages, error: unknown) {
  const forms = m.validation.forms;
  if (error instanceof ScheduleConflictError) return error.message;
  const code = (error as { code?: string }).code;
  if (code === "23P01") return forms.scheduleConflictSaved;
  if (code === "23505") return forms.scheduleDuplicate;
  if (code === "23503") return forms.scheduleMissingRefs;
  if (code === "42501") return m.actions.permission;
  if (code === "23514") {
    const message = (error as Error).message ?? "";
    if (message.includes("makeup duration")) return forms.scheduleMakeupDuration;
    return forms.scheduleInvalidValues;
  }
  return forms.scheduleSaveFailed;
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
  m: Messages,
  locale: string,
  params: {
    tenantId: string;
    staffId: string;
    room: string;
    occurrences: Occurrence[];
    excludeIds: string[];
  },
) {
  const forms = m.validation.forms;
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
    const when = formatKstDateTime(occurrence.startAt, locale);
    if (row.staff_clash) {
      return formatMessage(forms.scheduleConflictStaff, { when });
    }
    return formatMessage(forms.scheduleConflictRoom, { room: params.room, when });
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
  const { locale, messages: m } = await getRequestMessages();
  const forms = m.validation.forms;
  const input = parseScheduleInput(formData);
  const errors = validateScheduleInput(input);
  if (Object.keys(errors).length > 0) {
    return {
      errors: Object.fromEntries(
        Object.entries(errors).map(([field, key]) => [field, forms[key] ?? key]),
      ),
    };
  }

  const occurrences = buildOccurrences(input);
  if (occurrences.length === 0) {
    return { errors: { weekdays: forms.scheduleNoOccurrences } };
  }

  const seriesId = input.repeat === "weekly" ? randomUUID() : null;
  const kind = input.repeat === "weekly" ? "regular" : "single";
  const recurrenceRule =
    input.repeat === "weekly"
      ? JSON.stringify({ frequency: "weekly", weekdays: input.weekdays, until: input.until })
      : null;

  try {
    await withSession(session, async (db) => {
      const conflict = await findConflict(db, m, locale, {
        tenantId: session.tenantId,
        staffId: input.staffId,
        room: input.room,
        occurrences,
        excludeIds: [],
      });
      if (conflict) throw new ScheduleConflictError(conflict);

      const guardReason = text(formData, "guard_reason");
      const guardResult = await evaluateScheduleGuardsInTx(db, {
        tenantId: session.tenantId,
        clientId: input.clientId,
        staffId: input.staffId,
        occurrences,
        guardReason,
      });
      if (guardResult.blockingHit) {
        throw new ScheduleConflictError(guardResult.blockingHit.message);
      }

      const registration = await db.query<{ id: string }>(
        `SELECT id FROM client_service_registrations
         WHERE tenant_id = $1 AND client_id = $2 AND status = 'active'`,
        [session.tenantId, input.clientId],
      );
      // shortcut: several active services leave the link empty, a picker comes with billing.
      const registrationId = registration.rows.length === 1 ? registration.rows[0].id : null;

      for (const occurrence of occurrences) {
        await db.query(
          `INSERT INTO appointments
             (tenant_id, client_id, staff_id, room, start_at, end_at, kind, status,
              series_id, recurrence_rule, service_registration_id)
           VALUES ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, $7, 'scheduled',
                   $8, $9::jsonb, $10)`,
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
            registrationId,
          ],
        );
      }

      for (const hit of guardResult.hits) {
        await writeAudit(db, session, {
          action: `guard.${hit.code}_override`,
          entity: "appointment",
          entityId: null,
          summary: hit.message,
          detail: { ...hit.detail, clientId: input.clientId, staffId: input.staffId },
        });
      }
    });
  } catch (error) {
    return { errors: { form: scheduleErrorMessage(m, error) } };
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
  const { locale, messages: m } = await getRequestMessages();
  const forms = m.validation.forms;
  if (!isUuid(appointmentId)) return { errors: { form: forms.scheduleNotFound } };

  const input = parseScheduleInput(formData);
  const errors = validateScheduleInput(input);
  if (Object.keys(errors).length > 0) {
    return {
      errors: Object.fromEntries(
        Object.entries(errors).map(([field, key]) => [field, forms[key] ?? key]),
      ),
    };
  }
  const scope = text(formData, "scope") === "future" ? "future" : "one";
  const occurrences = buildOccurrences(input);

  try {
    await withSession(session, async (db) => {
      const current = await loadAppointment(db, session.tenantId, appointmentId);
      if (!current) throw new ScheduleConflictError(forms.scheduleNotFound);

      if (scope === "future" && current.series_id) {
        const future = await db.query<{ id: string; start_at: Date }>(
          `SELECT id, start_at
           FROM appointments
           WHERE tenant_id = $1 AND series_id = $2 AND start_at >= $3::timestamptz
             AND status = 'scheduled'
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
          throw new ScheduleConflictError(forms.scheduleSeriesMissing);
        }
        const conflict = await findConflict(db, m, locale, {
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
        if (!occurrence) throw new ScheduleConflictError(forms.scheduleDateTimeInvalid);
        const conflict = await findConflict(db, m, locale, {
          tenantId: session.tenantId,
          staffId: input.staffId,
          room: input.room,
          occurrences: [occurrence],
          excludeIds: [appointmentId],
        });
        if (conflict) throw new ScheduleConflictError(conflict);

        const guardReason = text(formData, "guard_reason");
        const guardResult = await evaluateScheduleGuardsInTx(db, {
          tenantId: session.tenantId,
          clientId: input.clientId,
          staffId: input.staffId,
          occurrences: [occurrence],
          excludeAppointmentIds: [appointmentId],
          guardReason,
        });
        if (guardResult.blockingHit) {
          throw new ScheduleConflictError(guardResult.blockingHit.message);
        }
        for (const hit of guardResult.hits) {
          await writeAudit(db, session, {
            action: `guard.${hit.code}_override`,
            entity: "appointment",
            entityId: appointmentId,
            summary: hit.message,
            detail: { ...hit.detail, clientId: input.clientId, staffId: input.staffId },
          });
        }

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
    return { errors: { form: scheduleErrorMessage(m, error) } };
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
           WHERE tenant_id = $1 AND series_id = $2 AND start_at >= $3::timestamptz
             AND status = 'scheduled'`,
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

export async function recordAttendance(
  appointmentId: string,
  status: string,
): Promise<{ ok: boolean; error?: string }> {
  const session = await requireSession();
  const { messages: m } = await getRequestMessages();
  const forms = m.validation.forms;
  if (session.role === "guardian") return { ok: false, error: m.actions.permission };
  if (!SCHEDULE_STATUS_VALUES.has(status)) {
    return { ok: false, error: forms.attendanceInvalid };
  }
  if (!isUuid(appointmentId)) return { ok: false, error: forms.scheduleNotFound };

  try {
    const updated = await withSession(session, async (db) => {
      const result = await db.query(
        `UPDATE appointments SET status = $1::appointment_status
         WHERE id = $2 AND tenant_id = $3
         RETURNING id`,
        [status, appointmentId, session.tenantId],
      );
      return Boolean(result.rowCount);
    });
    if (!updated) return { ok: false, error: forms.attendanceNotYours };
  } catch (error) {
    return { ok: false, error: scheduleErrorMessage(m, error) };
  }

  revalidatePath("/");
  revalidatePath("/schedule");
  return { ok: true };
}

export async function createMakeup(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireManager();
  const { locale, messages: m } = await getRequestMessages();
  const forms = m.validation.forms;
  const input = parseScheduleInput(formData);
  const errors = validateScheduleInput(input);
  if (Object.keys(errors).length > 0) {
    return {
      errors: Object.fromEntries(
        Object.entries(errors).map(([field, key]) => [field, forms[key] ?? key]),
      ),
    };
  }
  if (!input.makeupForId) return { errors: { form: forms.scheduleMakeupSource } };

  let occurrence: Occurrence | undefined;
  try {
    await withSession(session, async (db) => {
      const source = await loadAppointment(db, session.tenantId, input.makeupForId!);
      if (!source) throw new ScheduleConflictError(forms.scheduleMakeupSource);
      if (source.status !== "no_show" && source.status !== "canceled") {
        throw new ScheduleConflictError(forms.scheduleMakeupOnlyMissed);
      }
      // The makeup keeps the missed session's length; the DB trigger enforces it and the service link.
      const minutes = Math.round((source.end_at.getTime() - source.start_at.getTime()) / 60000);
      occurrence = buildOccurrences({ ...input, durationMinutes: minutes, repeat: "single" })[0];
      if (!occurrence) throw new ScheduleConflictError(forms.scheduleDateTimeInvalid);
      const conflict = await findConflict(db, m, locale, {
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
    return { errors: { form: scheduleErrorMessage(m, error) } };
  }

  revalidatePath("/");
  revalidatePath("/schedule");
  redirect(`/schedule?view=week&date=${occurrence!.date}&saved=makeup`);
}
