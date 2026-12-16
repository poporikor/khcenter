import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import {
  evaluatePaymentGuardsInTx,
  evaluateScheduleGuardsInTx,
  listGuardRules,
} from "@/lib/audit-package";
import { withSession } from "@/lib/db";
import { isUuid } from "@/lib/validation";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "login required" }, { status: 401 });
  if (session.role === "guardian") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const rules = await listGuardRules(session);
  return NextResponse.json({ rules }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "login required" }, { status: 401 });
  if (session.role === "guardian") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const mode = String(body.mode ?? "");
  if (mode === "schedule") {
    const clientId = String(body.clientId ?? "");
    const staffId = String(body.staffId ?? "");
    const startAt = new Date(String(body.startAt ?? ""));
    const endAt = new Date(String(body.endAt ?? ""));
    const guardReason = typeof body.guardReason === "string" ? body.guardReason : "";
    if (!isUuid(clientId) || !isUuid(staffId) || Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
      return NextResponse.json({ error: "invalid schedule guard payload" }, { status: 400 });
    }
    const result = await withSession(session, (db) =>
      evaluateScheduleGuardsInTx(db, {
        tenantId: session.tenantId,
        clientId,
        staffId,
        occurrences: [{ startAt, endAt }],
        guardReason,
      }),
    );
    return NextResponse.json(result);
  }

  if (mode === "payment") {
    const appointmentId = typeof body.appointmentId === "string" && isUuid(body.appointmentId) ? body.appointmentId : null;
    const serviceRegistrationId =
      typeof body.serviceRegistrationId === "string" && isUuid(body.serviceRegistrationId)
        ? body.serviceRegistrationId
        : null;
    const amount = Number(body.amount ?? 0);
    const paidOnIso = String(body.paidOn ?? "");
    const isCancelRepay = Boolean(body.isCancelRepay);
    if (!Number.isFinite(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(paidOnIso)) {
      return NextResponse.json({ error: "invalid payment guard payload" }, { status: 400 });
    }
    const result = await withSession(session, (db) =>
      evaluatePaymentGuardsInTx(db, {
        tenantId: session.tenantId,
        appointmentId,
        serviceRegistrationId,
        amount,
        paidOnIso,
        isCancelRepay,
      }),
    );
    return NextResponse.json(result);
  }

  return NextResponse.json({ error: "mode must be schedule or payment" }, { status: 400 });
}
