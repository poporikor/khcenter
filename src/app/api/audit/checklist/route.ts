import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { defaultAuditPeriod, evaluateChecklist } from "@/lib/audit-package";
import { canManageClients, isUuid } from "@/lib/validation";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "login required" }, { status: 401 });
  if (!canManageClients(session.role)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const sp = request.nextUrl.searchParams;
  const defaults = defaultAuditPeriod();
  const periodStart = sp.get("periodStart") && ISO_DATE.test(sp.get("periodStart")!) ? sp.get("periodStart")! : defaults.periodStart;
  const periodEnd = sp.get("periodEnd") && ISO_DATE.test(sp.get("periodEnd")!) ? sp.get("periodEnd")! : defaults.periodEnd;
  const serviceTypeIds = sp.getAll("serviceTypeId").filter(isUuid);

  const items = await evaluateChecklist(session, { periodStart, periodEnd, serviceTypeIds });
  const incompleteCount = items.filter(
    (item) => item.effectiveStatus === "missing" || item.effectiveStatus === "warning",
  ).length;

  return NextResponse.json(
    { periodStart, periodEnd, serviceTypeIds, incompleteCount, totalCount: items.length, items },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
