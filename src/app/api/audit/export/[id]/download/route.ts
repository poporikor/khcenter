import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { AUDIT_EXPORT_DIR } from "@/lib/audit-package";
import { withSession } from "@/lib/db";
import { canManageClients, isUuid } from "@/lib/validation";

export async function GET(
  _request: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return new NextResponse("login required", { status: 401 });
  if (!canManageClients(session.role)) return new NextResponse("forbidden", { status: 403 });

  const { id } = await ctx.params;
  if (!isUuid(id)) return new NextResponse("not found", { status: 404 });

  const pkg = await withSession(session, async (db) => {
    const res = await db.query<{
      id: string;
      title: string;
      storage_key: string | null;
      mime_type: string | null;
      status: string;
      purged_at: Date | null;
      expires_at: Date;
    }>(
      `SELECT id, title, storage_key, mime_type, status, purged_at, expires_at
       FROM audit_export_packages
       WHERE id = $1 AND tenant_id = $2`,
      [id, session.tenantId],
    );
    const row = res.rows[0];
    if (!row || !row.storage_key || row.purged_at || row.status !== "ready") return null;

    await db.query(
      `UPDATE audit_export_packages
       SET download_count = download_count + 1,
           last_downloaded_by = $2,
           last_downloaded_at = now()
       WHERE id = $1 AND tenant_id = $3`,
      [id, session.userId, session.tenantId],
    );

    await writeAudit(db, session, {
      action: "audit_package.download",
      entity: "audit_export_package",
      entityId: id,
      summary: `감사 패키지 ZIP 다운로드: ${row.title}`,
      detail: { storageKey: row.storage_key },
    });

    return row;
  });

  if (!pkg || !pkg.storage_key) return new NextResponse("not found", { status: 404 });

  const fullPath = path.resolve(AUDIT_EXPORT_DIR, pkg.storage_key);
  if (!fullPath.startsWith(path.resolve(AUDIT_EXPORT_DIR) + path.sep)) {
    return new NextResponse("not found", { status: 404 });
  }
  const bytes = await fs.readFile(fullPath).catch(() => null);
  if (!bytes) return new NextResponse("file missing", { status: 404 });

  const safeFilename = `audit-package-${pkg.id.slice(0, 8)}.zip`;
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": pkg.mime_type ?? "application/zip",
      "Content-Length": String(bytes.length),
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
