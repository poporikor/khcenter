import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { buildCsvUtf8Bom } from "@/lib/audit-guards";
import { defaultAuditPeriod, getAuditWorkspaceData } from "@/lib/audit-package";
import { canManageClients, isUuid } from "@/lib/validation";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return new NextResponse("login required", { status: 401 });
  if (!canManageClients(session.role)) return new NextResponse("forbidden", { status: 403 });

  const sp = request.nextUrl.searchParams;
  const defaults = defaultAuditPeriod();
  const periodStart =
    sp.get("periodStart") && ISO_DATE.test(sp.get("periodStart")!)
      ? sp.get("periodStart")!
      : defaults.periodStart;
  const periodEnd =
    sp.get("periodEnd") && ISO_DATE.test(sp.get("periodEnd")!)
      ? sp.get("periodEnd")!
      : defaults.periodEnd;
  const serviceTypeIds = sp.getAll("serviceTypeId").filter(isUuid);

  const data = await getAuditWorkspaceData(session, { periodStart, periodEnd, serviceTypeIds });
  const csv = buildCsvUtf8Bom(
    ["일자", "귀속월", "사업", "구분", "결제수단", "항목", "적요", "거래처", "금액", "증빙번호", "상태", "비고"],
    data.cashbookEntries.map((e) => [
      e.entryDate,
      e.fiscalMonth,
      e.serviceName ?? "공통 운영",
      e.direction === "in" ? "수입" : "지출",
      e.accountType,
      e.category,
      e.summary,
      e.counterparty,
      e.amount,
      e.voucherDocNo,
      e.status === "posted" ? "확정" : "취소",
      e.status === "voided" ? e.voidReason ?? "" : e.memo,
    ]),
  );

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="cashbook-${periodStart}-${periodEnd}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
