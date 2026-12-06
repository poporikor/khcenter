import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { withSession } from "@/lib/db";
import { isUuid } from "@/lib/validation";

const AUDIO_DIR = process.env.AUDIO_DIR ?? path.join(process.cwd(), "storage", "audio");
const notFound = () => new NextResponse("not found", { status: 404 });

// Plays a kept voice memo. RLS on audio_assets decides who may see the row
// (assigned therapist, owner, manager); guardians are refused up front.
export async function GET(_request: NextRequest, ctx: { params: Promise<{ appointmentId: string; assetId: string }> }) {
  const session = await getSession();
  if (!session) return new NextResponse("login required", { status: 401 });
  if (session.role === "guardian") return new NextResponse("forbidden", { status: 403 });
  const { appointmentId, assetId } = await ctx.params;
  if (!isUuid(appointmentId) || !isUuid(assetId)) return notFound();

  const row = await withSession(session, async (db) =>
    (
      await db.query<{ storage_key: string; mime_type: string }>(
        "SELECT storage_key, mime_type FROM audio_assets WHERE id = $1 AND appointment_id = $2 AND purged_at IS NULL",
        [assetId, appointmentId],
      )
    ).rows[0],
  );
  if (!row) return notFound();

  const file = path.resolve(AUDIO_DIR, row.storage_key);
  if (!file.startsWith(path.resolve(AUDIO_DIR) + path.sep)) return notFound();
  const bytes = await fs.readFile(file).catch(() => null);
  if (!bytes) return notFound();
  // shortcut: whole file, no Range support (files are <= 10MB); add ranges if seeking matters.
  return new NextResponse(new Uint8Array(bytes), {
    headers: { "Content-Type": row.mime_type, "Content-Length": String(bytes.length), "Cache-Control": "private, no-store" },
  });
}
