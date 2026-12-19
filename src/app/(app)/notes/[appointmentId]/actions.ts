"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { withSession } from "@/lib/db";
import { getRequestMessages } from "@/lib/i18n/server";
import { createMission, transitionMission, type MissionAction } from "@/lib/missions";
import { NOTE_CONTENT_KEYS, type NoteContent } from "@/lib/notes";
import { signSessionAppointment, type SessionSignerKind } from "@/lib/session-signatures";
import { parseClientIp, parseUserAgent } from "@/lib/signature";
import type { FormState } from "@/lib/validation";

const STATUSES = new Set(["draft", "review", "approved"]);

export async function saveNote(
  appointmentId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/");
  const { messages: m } = await getRequestMessages();
  const forms = m.validation.forms;

  const statusValue = String(formData.get("status") ?? "draft");
  const status = STATUSES.has(statusValue) ? statusValue : "draft";
  const content = Object.fromEntries(
    NOTE_CONTENT_KEYS.map((key) => [key, String(formData.get(key) ?? "").trim()]),
  ) as NoteContent;

  if (content.domain) {
    const knownArea = await withSession(session, async (db) => {
      const result = await db.query(
        "SELECT 1 FROM service_areas WHERE code = $1 AND active",
        [content.domain],
      );
      return Boolean(result.rowCount);
    });
    if (!knownArea) {
      return { errors: { domain: forms.serviceAreaRequired } };
    }
  }
  if (content.domain === "other" && !content.domain_memo) {
    return { errors: { domainMemo: forms.serviceAreaMemoRequired } };
  }

  try {
    await withSession(session, async (db) => {
      await db.query(
        `INSERT INTO session_notes
           (tenant_id, appointment_id, content, status, approved_by, approved_at, created_by, updated_by)
         VALUES ($1, $2, $3::jsonb, $4::note_status, $5,
                 CASE WHEN $4 = 'approved' THEN now() ELSE NULL END, $6, $6)
         ON CONFLICT (appointment_id) DO UPDATE SET
           content = EXCLUDED.content,
           status = EXCLUDED.status,
           approved_by = EXCLUDED.approved_by,
           approved_at = EXCLUDED.approved_at,
           updated_by = EXCLUDED.updated_by`,
        [
          session.tenantId,
          appointmentId,
          JSON.stringify(content),
          status,
          status === "approved" ? session.userId : null,
          session.userId,
        ],
      );
    });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "23514") {
      return { errors: { form: forms.noteInvalid } };
    }
    return { errors: { form: forms.noteSaveFailed } };
  }

  revalidatePath("/");
  revalidatePath("/clients", "layout");
  redirect(`/notes/${appointmentId}?saved=1`);
}

export async function createMissionAction(
  appointmentId: string,
  clientId: string,
  formData: FormData,
): Promise<void> {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/");
  const title = String(formData.get("title") ?? "").trim();
  const instruction = String(formData.get("instruction") ?? "").trim();
  const domain = String(formData.get("domain") ?? "").trim();
  const durationMinutes = Number(formData.get("duration_minutes") ?? 5);
  await createMission(session, {
    appointmentId,
    clientId,
    title,
    instruction,
    domain,
    durationMinutes: Number.isInteger(durationMinutes) ? durationMinutes : 5,
  });
  revalidatePath(`/notes/${appointmentId}`);
}

export async function missionTransitionAction(
  appointmentId: string,
  missionId: string,
  action: MissionAction,
): Promise<void> {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/");
  let linkedNoteId: string | undefined;
  if (action === "done") {
    // 다음 회기 노트 연계: 같은 아동의 이후 첫 회기에 저장된 노트를 찾아 연결.
    linkedNoteId = await withSession(session, async (db) => {
      const result = await db.query<{ note_id: string }>(
        `SELECT n.id AS note_id
         FROM appointments a
         JOIN session_notes n ON n.appointment_id = a.id AND n.tenant_id = a.tenant_id
         WHERE a.client_id = (SELECT client_id FROM appointments WHERE id = $1)
           AND a.start_at > (SELECT start_at FROM appointments WHERE id = $1)
         ORDER BY a.start_at
         LIMIT 1`,
        [appointmentId],
      );
      return result.rows[0]?.note_id;
    });
  }
  await transitionMission(session, missionId, action, linkedNoteId);
  revalidatePath(`/notes/${appointmentId}`);
}

export async function signSessionAction(
  appointmentId: string,
  formData: FormData,
): Promise<void> {
  const session = await requireSession();
  const signerKindRaw = String(formData.get("signer_kind") ?? "").trim();
  const signerKind: SessionSignerKind = signerKindRaw === "guardian" ? "guardian" : "provider";
  const signerName = String(formData.get("signer_name") ?? "").trim();
  const signatureData = String(formData.get("signature_data") ?? "").trim();
  const supersedesId = String(formData.get("supersedes_id") ?? "").trim() || null;

  const reqHeaders = await headers();
  const result = await signSessionAppointment(session, {
    appointmentId,
    signerKind,
    signerName,
    signatureDataUrl: signatureData,
    supersedesId,
    ip: parseClientIp(reqHeaders),
    userAgent: parseUserAgent(reqHeaders),
  });

  if (!result.ok) {
    redirect(`/notes/${appointmentId}?signError=${encodeURIComponent(result.error)}#signatures`);
  }

  revalidatePath(`/notes/${appointmentId}`);
  revalidatePath("/notes");
  revalidatePath("/audit");
  redirect(`/notes/${appointmentId}?signSaved=${signerKind}#signatures`);
}
