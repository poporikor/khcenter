import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { defaultAuditPeriod, generateAuditExportPackage } from "@/lib/audit-package";
import { canManageClients, isUuid } from "@/lib/validation";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "login required" }, { status: 401 });
  if (!canManageClients(session.role)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const defaults = defaultAuditPeriod();
  const periodStart =
    typeof body.periodStart === "string" && ISO_DATE.test(body.periodStart)
      ? body.periodStart
      : defaults.periodStart;
  const periodEnd =
    typeof body.periodEnd === "string" && ISO_DATE.test(body.periodEnd)
      ? body.periodEnd
      : defaults.periodEnd;
  if (periodEnd < periodStart) {
    return NextResponse.json({ error: "periodEnd must be >= periodStart" }, { status: 400 });
  }

  const serviceTypeIds = Array.isArray(body.serviceTypeIds)
    ? body.serviceTypeIds.map(String).filter(isUuid)
    : [];
  const maskPii = body.maskPii !== false;
  const title =
    typeof body.title === "string" && body.title.trim().length > 0
      ? body.title.trim().slice(0, 200)
      : `지도점검 감사 패키지 (${periodStart}~${periodEnd})`;

  const pkg = await generateAuditExportPackage(session, {
    title,
    periodStart,
    periodEnd,
    serviceTypeIds,
    maskPii,
  });

  return NextResponse.json({ package: pkg }, { status: 201 });
}
