// AI-06 DB 접근 계층 — 노쇼 회기 목록 + 치료사 busy 구간 (확정 쓰기는 기존 createMakeup 사용).

import type { Session } from "./auth";
import { withSession } from "./db";
import { APPOINTMENT_SELECT, mapAppointment, type Appointment, type RawAppointment } from "./data";

// 최근 30일 내 결석(no_show) 회기 중 아직 보강이 만들어지지 않은 것.
export async function listNoShowAppointments(session: Session): Promise<Appointment[]> {
  if (session.role === "guardian") return [];
  return withSession(session, async (db) => {
    const result = await db.query<RawAppointment>(
      `${APPOINTMENT_SELECT}
       WHERE a.status = 'no_show'
         AND a.start_at > now() - interval '30 days'
         AND NOT EXISTS (
           SELECT 1 FROM appointments m
           WHERE m.makeup_for_id = a.id AND m.tenant_id = a.tenant_id
         )
       ORDER BY a.start_at DESC
       LIMIT 20`,
    );
    return result.rows.map(mapAppointment);
  });
}

// 치료사 busy 구간 (취소 제외) — 보강 후보 계산 입력.
export async function getStaffBusySlots(
  session: Session,
  staffId: string,
  fromDate: string,
  days: number,
): Promise<{ start: Date; end: Date }[]> {
  return withSession(session, async (db) => {
    const result = await db.query<{ start_at: Date; end_at: Date }>(
      `SELECT start_at, end_at FROM appointments
       WHERE tenant_id = $1 AND staff_id = $2 AND status <> 'canceled'
         AND start_at >= ($3::date::timestamptz AT TIME ZONE 'Asia/Seoul')
         AND start_at < ($3::date::timestamptz AT TIME ZONE 'Asia/Seoul') + ($4 || ' days')::interval`,
      [session.tenantId, staffId, fromDate, String(Math.min(Math.max(days, 1), 31))],
    );
    return result.rows.map((row) => ({ start: row.start_at, end: row.end_at }));
  });
}
