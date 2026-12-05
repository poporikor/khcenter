"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { withSession } from "@/lib/db";

export async function saveNote(appointmentId: string, formData: FormData) {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/");

  const content = String(formData.get("content") ?? "").trim();
  const status = formData.get("status") === "approved" ? "approved" : "draft";

  if (content.length === 0) redirect(`/notes/${appointmentId}?error=empty`);
  if (content.length > 20000) redirect(`/notes/${appointmentId}?error=long`);

  await withSession(session, async (db) => {
    await db.query(
      `INSERT INTO session_notes
         (tenant_id, appointment_id, content, status, approved_by, approved_at, created_by, updated_by)
       VALUES ($1, $2, $3, $4::note_status, $5,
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
        content,
        status,
        status === "approved" ? session.userId : null,
        session.userId,
      ],
    );
  });

  revalidatePath("/");
  revalidatePath("/clients", "layout");
  redirect(`/notes/${appointmentId}?saved=1`);
}
