// AI-11 play missions DB layer (docs/m3-intelligence-design.md §4).
import type { Session } from "@/lib/auth";
import { withSession } from "@/lib/db";
import {
  canTransitionMission,
  validateMissionInput,
  type MissionStatus,
} from "@/lib/mission-rules";

export type PlayMissionRow = {
  id: string;
  client_id: string;
  appointment_id: string;
  title: string;
  instruction: string;
  domain: string;
  duration_minutes: number;
  status: MissionStatus;
  completed_at: string | null;
  linked_note_id: string | null;
};

export async function listMissionsForAppointment(
  session: Session,
  appointmentId: string,
): Promise<PlayMissionRow[]> {
  return withSession(session, async (db) => {
    const result = await db.query<PlayMissionRow>(
      `SELECT id, client_id, appointment_id, title, instruction, domain,
              duration_minutes, status, completed_at::text, linked_note_id
       FROM play_missions
       WHERE appointment_id = $1
       ORDER BY created_at DESC`,
      [appointmentId],
    );
    return result.rows;
  });
}

export async function createMission(
  session: Session,
  input: {
    appointmentId: string;
    clientId: string;
    title: string;
    instruction: string;
    domain: string;
    durationMinutes: number;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const invalid = validateMissionInput({
    title: input.title,
    durationMinutes: input.durationMinutes,
  });
  if (Object.keys(invalid).length > 0) return { ok: false, error: "invalid" };
  return withSession(session, async (db) => {
    try {
      await db.query(
        `INSERT INTO play_missions
           (tenant_id, client_id, appointment_id, title, instruction, domain, duration_minutes, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          session.tenantId,
          input.clientId,
          input.appointmentId,
          input.title.trim(),
          input.instruction,
          input.domain,
          input.durationMinutes,
          session.userId,
        ],
      );
      return { ok: true };
    } catch (error) {
      if ((error as { code?: string }).code === "42501") return { ok: false, error: "permission" };
      return { ok: false, error: "saveFailed" };
    }
  });
}

export type MissionAction = "approve" | "send" | "done" | "skip";

export async function transitionMission(
  session: Session,
  id: string,
  action: MissionAction,
  linkedNoteId?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const target: MissionStatus | null =
    action === "approve" ? "approved"
    : action === "send" ? "sent"
    : action === "done" ? "done"
    : action === "skip" ? "skipped"
    : null;
  if (!target) return { ok: false, error: "invalid_action" };
  return withSession(session, async (db) => {
    const current = await db.query<{ status: MissionStatus }>(
      "SELECT status FROM play_missions WHERE id = $1",
      [id],
    );
    const row = current.rows[0];
    if (!row) return { ok: false, error: "not_found" };
    if (!canTransitionMission(row.status, target)) {
      return { ok: false, error: `invalid mission transition: ${row.status} -> ${target}` };
    }
    try {
      await db.query(
        `UPDATE play_missions SET
           status = $2,
           completed_at = CASE WHEN $2 = 'done' THEN coalesce(completed_at, now()) ELSE completed_at END,
           linked_note_id = CASE WHEN $2 = 'done' THEN coalesce($3::uuid, linked_note_id) ELSE linked_note_id END
         WHERE id = $1`,
        [id, target, linkedNoteId ?? null],
      );
      return { ok: true };
    } catch (error) {
      if ((error as { code?: string }).code === "42501") return { ok: false, error: "permission" };
      return { ok: false, error: "saveFailed" };
    }
  });
}
