import type { Session } from "./auth";
import {
  expectedSessionAmount,
  monthBounds,
  summarizeMonth,
  type PaymentSummary,
} from "./billing-rules";
import { listClientOptions, type ClientOption } from "./data";
import { withSession } from "./db";

export type PaymentEntry = {
  id: string;
  clientName: string;
  serviceName: string | null;
  category: "private" | "copay";
  amount: number;
  paidOn: string;
  memo: string | null;
};

export type BillableAppointment = {
  id: string;
  clientId: string;
  clientName: string;
  startAt: Date;
  serviceRegistrationId: string | null;
};

export type PaymentOverview = {
  month: string;
  summary: PaymentSummary;
  payments: PaymentEntry[];
  appointments: BillableAppointment[];
  clients: ClientOption[];
};

export async function getPaymentOverview(
  session: Session,
  month: string,
): Promise<PaymentOverview> {
  const { start, next } = monthBounds(month);
  const payments = await withSession(session, async (db) => {
    const expected = await db.query<{
      client_id: string;
      client_name: string;
      sessions: number;
      unit_price: number | null;
      self_pay: number | null;
      category: string;
    }>(
      `SELECT a.client_id, c.name AS client_name,
              count(*)::int AS sessions,
              pv.unit_price, va.self_pay, st.category
       FROM appointments a
       JOIN clients c ON c.id = a.client_id AND c.tenant_id = a.tenant_id
       JOIN client_service_registrations r
         ON r.id = a.service_registration_id AND r.tenant_id = a.tenant_id
       JOIN service_types st ON st.id = r.service_type_id AND st.tenant_id = r.tenant_id
       LEFT JOIN LATERAL (
         SELECT v.unit_price
         FROM service_profile_versions v
         WHERE v.service_type_id = st.id
           AND v.tenant_id = st.tenant_id
           AND v.effective_from <= (a.start_at AT TIME ZONE 'Asia/Seoul')::date
         ORDER BY v.effective_from DESC, v.version DESC
         LIMIT 1
       ) pv ON true
       LEFT JOIN voucher_accounts va
         ON va.registration_id = r.id AND va.tenant_id = r.tenant_id
       WHERE a.status IN ('done', 'scheduled')
         AND (a.start_at AT TIME ZONE 'Asia/Seoul')::date >= $1::date
         AND (a.start_at AT TIME ZONE 'Asia/Seoul')::date < $2::date
       GROUP BY a.client_id, c.name, pv.unit_price, va.self_pay, st.category`,
      [start, next],
    );

    // A child can have sessions from several services in one month.
    const expectedByClient = new Map<string, { clientId: string; clientName: string; expected: number }>();
    for (const row of expected.rows) {
      const current = expectedByClient.get(row.client_id) ?? {
        clientId: row.client_id,
        clientName: row.client_name,
        expected: 0,
      };
      current.expected +=
        row.sessions * expectedSessionAmount(row.category, row.unit_price ?? 0, row.self_pay);
      expectedByClient.set(row.client_id, current);
    }

    const paid = await db.query<{ client_id: string; client_name: string; paid: number }>(
      `SELECT p.client_id, c.name AS client_name, sum(p.amount)::int AS paid
       FROM payments p
       JOIN clients c ON c.id = p.client_id AND c.tenant_id = p.tenant_id
       WHERE p.billing_month = $1::date
       GROUP BY p.client_id, c.name`,
      [start],
    );
    for (const row of paid.rows) {
      if (!expectedByClient.has(row.client_id)) {
        expectedByClient.set(row.client_id, {
          clientId: row.client_id,
          clientName: row.client_name,
          expected: 0,
        });
      }
    }

    const entries = await db.query<{
      id: string;
      client_name: string;
      service_name: string | null;
      category: "private" | "copay";
      amount: number;
      paid_on: string;
      memo: string | null;
    }>(
      `SELECT p.id, c.name AS client_name, st.name AS service_name, p.category, p.amount,
              to_char(p.paid_on, 'YYYY-MM-DD') AS paid_on, p.memo
       FROM payments p
       JOIN clients c ON c.id = p.client_id AND c.tenant_id = p.tenant_id
       LEFT JOIN client_service_registrations r
         ON r.id = p.service_registration_id AND r.tenant_id = p.tenant_id
       LEFT JOIN service_types st ON st.id = r.service_type_id AND st.tenant_id = r.tenant_id
       WHERE p.billing_month = $1::date
       ORDER BY p.paid_on DESC, p.created_at DESC`,
      [start],
    );

    const appointments = await db.query<{
      id: string;
      client_id: string;
      client_name: string;
      start_at: Date;
      service_registration_id: string | null;
    }>(
      `SELECT a.id, a.client_id, c.name AS client_name, a.start_at, a.service_registration_id
       FROM appointments a
       JOIN clients c ON c.id = a.client_id AND c.tenant_id = a.tenant_id
       WHERE a.status IN ('done', 'scheduled')
         AND (a.start_at AT TIME ZONE 'Asia/Seoul')::date >= $1::date
         AND (a.start_at AT TIME ZONE 'Asia/Seoul')::date < $2::date
       ORDER BY a.start_at`,
      [start, next],
    );

    return {
      summary: summarizeMonth(
        [...expectedByClient.values()],
        paid.rows.map((row) => ({ clientId: row.client_id, paid: row.paid })),
      ),
      payments: entries.rows.map((row) => ({
        id: row.id,
        clientName: row.client_name,
        serviceName: row.service_name,
        category: row.category,
        amount: row.amount,
        paidOn: row.paid_on,
        memo: row.memo,
      })),
      appointments: appointments.rows.map((row) => ({
        id: row.id,
        clientId: row.client_id,
        clientName: row.client_name,
        startAt: row.start_at,
        serviceRegistrationId: row.service_registration_id,
      })),
    };
  });

  return { month, ...payments, clients: await listClientOptions(session) };
}
