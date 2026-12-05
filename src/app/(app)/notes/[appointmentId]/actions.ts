"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { withSession } from "@/lib/db";
import { NOTE_CONTENT_KEYS, type NoteContent } from "@/lib/notes";
import type { FormState } from "@/lib/validation";

const STATUSES = new Set(["draft", "review", "approved"]);

export async function saveNote(
  appointmentId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/");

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
      return { errors: { domain: "영역을 목록에서 선택해 주세요." } };
    }
  }
  if (content.domain === "other" && !content.domain_memo) {
    return { errors: { domainMemo: "기타 영역은 메모를 입력해 주세요." } };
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
      return { errors: { form: "영역과 메모를 확인해 주세요." } };
    }
    return { errors: { form: "일지를 저장하지 못했습니다. 다시 시도해 주세요." } };
  }

  revalidatePath("/");
  revalidatePath("/clients", "layout");
  redirect(`/notes/${appointmentId}?saved=1`);
}
