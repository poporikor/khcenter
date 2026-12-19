import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { AUDIO_MAX_BYTES, audioKind, validateAudio } from "@/lib/audio";
import { withSession } from "@/lib/db";
import { getRequestMessages } from "@/lib/i18n/server";
import { isUuid } from "@/lib/validation";

// Audio stays on local disk, outside git and outside the DB (the DB keeps a pointer).
const AUDIO_DIR = process.env.AUDIO_DIR ?? path.join(process.cwd(), "storage", "audio");
const MODELS = new Set(["browser", "mock", "manual"]); // "mock": stale clients, text is dropped
const fail = (message: string, status: number) => NextResponse.json({ ok: false, error: message }, { status });

export async function POST(request: NextRequest, ctx: { params: Promise<{ appointmentId: string }> }) {
  const { messages: m } = await getRequestMessages();
  const forms = m.validation.forms;
  const audioProblems: Record<string, string> = {
    audioEmpty: m.voice.audioEmpty,
    audioTooLarge: m.voice.audioTooLarge,
    audioUnsupported: m.voice.audioUnsupported,
    audioMismatch: m.voice.audioMismatch,
  };
  const session = await getSession();
  if (!session) return fail(forms.loginRequired, 401);
  if (session.role === "guardian") return fail(m.actions.permission, 403);
  const { appointmentId } = await ctx.params;
  if (!isUuid(appointmentId)) return fail(forms.sessionNotFound, 404);

  // Reject oversized bodies before parsing them.
  if (Number(request.headers.get("content-length") ?? 0) > AUDIO_MAX_BYTES + 65536) {
    return fail(m.voice.audioTooLarge, 413);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(forms.requestUnreadable, 400);
  }

  const sent = String(form.get("transcript") ?? "").trim().slice(0, 20000);
  const model = String(form.get("model") ?? "manual");
  if (!MODELS.has(model)) return fail(forms.audioModelInvalid, 400);
  const transcript = model === "mock" ? "" : sent;
  const file = form.get("audio");
  const audio = file instanceof File && file.size > 0 ? file : null;
  if (!audio && !transcript) return fail(forms.memoEmpty, 400);

  let bytes: Buffer | null = null;
  if (audio) {
    const head = new Uint8Array(await audio.slice(0, 16).arrayBuffer());
    const problem = validateAudio({ size: audio.size, type: audio.type, head });
    if (problem) return fail(audioProblems[problem] ?? problem, 400);
    bytes = Buffer.from(await audio.arrayBuffer());
  }

  const source = form.get("source") === "upload" ? "upload" : "recording";
  const seconds = Number.parseInt(String(form.get("duration") ?? ""), 10);
  const duration = Number.isInteger(seconds) && seconds >= 0 && seconds <= 3600 ? seconds : null;

  const assetId = randomUUID();
  const storageKey = audio ? `${session.tenantId}/${assetId}.${audioKind(audio.type)}` : null;
  let written = false;
  try {
    const result = await withSession(session, async (db) => {
      const found = await db.query("SELECT 1 FROM appointments WHERE id = $1", [appointmentId]);
      if (!found.rowCount) return null;

      let audioId: string | null = null;
      if (audio && bytes && storageKey) {
        const sha256 = createHash("sha256").update(bytes).digest("hex");
        const same = await db.query<{ id: string }>(
          "SELECT id FROM audio_assets WHERE appointment_id = $1 AND sha256 = $2",
          [appointmentId, sha256],
        );
        if (same.rows[0]) {
          audioId = same.rows[0].id;
        } else {
          await db.query(
            `INSERT INTO audio_assets
               (id, tenant_id, appointment_id, source, mime_type, size_bytes, duration_sec,
                storage_key, sha256, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [assetId, session.tenantId, appointmentId, source, audio.type.split(";")[0], audio.size,
              duration, storageKey, sha256, session.userId],
          );
          await fs.mkdir(path.dirname(path.join(AUDIO_DIR, storageKey)), { recursive: true });
          await fs.writeFile(path.join(AUDIO_DIR, storageKey), bytes);
          written = true;
          audioId = assetId;
        }
      }
      let draftId: string | null = null;
      if (transcript) {
        draftId = (
          await db.query<{ id: string }>(
            `INSERT INTO ai_drafts (tenant_id, appointment_id, audio_asset_id, transcript, model, created_by)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
            [session.tenantId, appointmentId, audioId, transcript, model, session.userId],
          )
        ).rows[0].id;
      }
      return { audioId, draftId };
    });
    if (!result) return fail(forms.sessionNotFound, 404);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (written && storageKey) await fs.rm(path.join(AUDIO_DIR, storageKey), { force: true });
    const code = (error as { code?: string }).code;
    if (code === "42501") return fail(m.actions.permission, 403);
    return fail(forms.noteSaveFailed, 500);
  }
}
