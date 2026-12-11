import type { Session } from "./auth";
import { writeAudit } from "./audit";
import { monthBounds } from "./billing-rules";
import { withSession, type Db } from "./db";
import {
  calculateHourlyWork,
  calculateMakeupOffset,
  calculatePeriodScheduleDates,
  calculateSessionEvent,
  formatKrwPlain,
  kstDateParts,
  resolveStaffPayrollConfig,
  summarizeDualAxis,
  type AttendanceAnomaly,
  type AttendanceLogInput,
  type AttendanceSource,
  type CustomPayrollItem,
  type DisputeStatus,
  type DualAxisSummary,
  type PayMode,
  type PayrollEventKind,
  type PayrollPeriodStatus,
  type PayrollPolicy,
  type PeriodAxis,
  type ServiceRateOverride,
  type ShiftKind,
  type StaffPayrollProfile,
} from "./payroll-rules";

export type PayrollStaffMember = {
  userId: string;
  staffId: string | null;
  name: string;
  role: string;
};

export type PayrollPeriodRow = {
  id: string | null;
  period: string;
  status: PayrollPeriodStatus;
  policyVersionId: string | null;
  closedByName: string | null;
  closedAt: Date | null;
  reopenedByName: string | null;
  reopenedAt: Date | null;
  note: string | null;
};

export type PayrollEventRecord = {
  id: string;
  staffId: string;
  staffName: string;
  appointmentId: string | null;
  clientName: string | null;
  kind: PayrollEventKind;
  payPeriod: string;
  attributionPeriod: string;
  quantity: number | null;
  unitAmount: number | null;
  settledAmount: number;
  offsetOfEventId: string | null;
  originalStaffId: string | null;
  originalStaffName: string | null;
  policySnapshot: Record<string, unknown>;
  explanation: string;
  noteWarning: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type PayrollStatementRecord = {
  id: string;
  periodId: string;
  period: string;
  staffId: string;
  staffName: string;
  totalAmount: number;
  grossAmount: number;
  externalDeductionAmount: number;
  externalDeductionNote: string;
  netReferenceAmount: number;
  breakdown: DualAxisSummary & { eventCount?: number };
  issuedAt: Date;
};

export type PayrollDisputeRecord = {
  id: string;
  staffId: string;
  staffName: string;
  periodId: string | null;
  period: string | null;
  eventId: string | null;
  eventExplanation: string | null;
  body: string;
  status: DisputeStatus;
  resolution: string | null;
  resolvedByName: string | null;
  createdAt: Date;
  resolvedAt: Date | null;
};

export type StaffShiftRecord = {
  id: string;
  staffId: string;
  staffName: string;
  startsAt: Date;
  endsAt: Date;
  kind: ShiftKind;
  note: string | null;
};

export type AttendanceRecord = {
  id: string;
  staffId: string;
  staffName: string;
  shiftId: string | null;
  kind: "in" | "out";
  occurredAt: Date;
  source: AttendanceSource;
  confidence: number | null;
  deviceId: string | null;
  verified: boolean;
  adjustedByName: string | null;
  adjustReason: string | null;
};

export type HeldAppointmentNote = {
  appointmentId: string;
  staffId: string;
  staffName: string;
  clientName: string;
  startAt: Date;
  expectedAmount: number;
};

export type StaffPayrollSummary = {
  staffId: string;
  staffName: string;
  payMode: PayMode;
  summary: DualAxisSummary;
  events: PayrollEventRecord[];
  noteWarningCount: number;
  statement: PayrollStatementRecord | null;
};

export type PayrollAuditRow = {
  id: string;
  actorName: string;
  action: string;
  summary: string;
  createdAt: Date;
};

export type PayrollOverview = {
  month: string;
  period: PayrollPeriodRow;
  scheduleDates: { closingDate: string; paydayDate: string };
  policy: PayrollPolicy;
  staffMembers: PayrollStaffMember[];
  staffSummaries: StaffPayrollSummary[];
  events: PayrollEventRecord[];
  exceptions: PayrollEventRecord[];
  statements: PayrollStatementRecord[];
  disputes: PayrollDisputeRecord[];
  shifts: StaffShiftRecord[];
  attendance: AttendanceRecord[];
  anomalies: AttendanceAnomaly[];
  heldAppointments: HeldAppointmentNote[];
  auditLogs: PayrollAuditRow[];
  totals: {
    attributionTotal: number;
    payPeriodTotal: number;
    exceptionCount: number;
    openDisputeCount: number;
    anomalyCount: number;
  };
};

export type TherapistPayrollView = {
  month: string;
  period: PayrollPeriodRow;
  scheduleDates: { closingDate: string; paydayDate: string };
  policy: PayrollPolicy;
  myProfile: StaffPayrollProfile | null;
  summary: DualAxisSummary;
  events: PayrollEventRecord[];
  currentStatement: PayrollStatementRecord | null;
  recentStatements: PayrollStatementRecord[];
  shifts: StaffShiftRecord[];
  attendance: AttendanceRecord[];
  anomalies: AttendanceAnomaly[];
  disputes: PayrollDisputeRecord[];
};

export type OwnerPayrollEstimate = {
  month: string;
  totalEstimated: number;
  staffCount: number;
  exceptionCount: number;
  openDisputeCount: number;
  periodStatus: PayrollPeriodStatus;
};

type RawPolicy = {
  id: string;
  version: number;
  effective_from: string;
  pay_mode: PayMode;
  default_session_unit_amount: number;
  center_share_percent: number;
  therapist_share_percent: number;
  hourly_rate: number;
  base_monthly_salary: number;
  service_rate_overrides: Record<string, ServiceRateOverride> | null;
  same_day_cancel_cutoff_time: string;
  cancel_pay_rate: number;
  no_show_pay_rate: number;
  fixed_standby_allowance: number;
  makeup_offset_enabled: boolean;
  require_note_approval: boolean;
  closing_day: number;
  payday_day: number;
  payday_month_offset: 0 | 1;
  default_period_axis: PeriodAxis;
  waiting_deduction_minutes: number;
  break_deduction_minutes: number;
  deduct_session_overlap_from_hourly: boolean;
  custom_items: CustomPayrollItem[] | null;
  allow_manager_close: boolean;
  note: string;
  created_at: Date;
};

type RawStaffProfile = {
  id: string;
  staff_id: string;
  version: number;
  effective_from: string;
  pay_mode: PayMode | null;
  session_unit_amount: number | null;
  center_share_percent: number | null;
  therapist_share_percent: number | null;
  hourly_rate: number | null;
  base_monthly_salary: number | null;
  cancel_pay_rate: number | null;
  no_show_pay_rate: number | null;
  custom_items: CustomPayrollItem[] | null;
  note: string;
  created_at: Date;
};

const POLICY_SELECT = `
  SELECT
    id, version, to_char(effective_from, 'YYYY-MM-DD') AS effective_from,
    pay_mode, default_session_unit_amount, center_share_percent, therapist_share_percent,
    hourly_rate, base_monthly_salary, service_rate_overrides,
    same_day_cancel_cutoff_time, cancel_pay_rate, no_show_pay_rate,
    fixed_standby_allowance, makeup_offset_enabled, require_note_approval,
    closing_day, payday_day, payday_month_offset, default_period_axis,
    waiting_deduction_minutes, break_deduction_minutes, deduct_session_overlap_from_hourly,
    custom_items, allow_manager_close, note, created_at
  FROM payroll_policy_versions
`;

const STAFF_PROFILE_SELECT = `
  SELECT
    id, staff_id, version, to_char(effective_from, 'YYYY-MM-DD') AS effective_from,
    pay_mode, session_unit_amount, center_share_percent, therapist_share_percent,
    hourly_rate, base_monthly_salary, cancel_pay_rate, no_show_pay_rate,
    custom_items, note, created_at
  FROM staff_payroll_profiles
`;

function mapPolicy(row: RawPolicy): PayrollPolicy {
  return {
    id: row.id,
    version: row.version,
    effectiveFrom: row.effective_from,
    payMode: row.pay_mode,
    defaultSessionUnitAmount: row.default_session_unit_amount,
    centerSharePercent: row.center_share_percent,
    therapistSharePercent: row.therapist_share_percent,
    hourlyRate: row.hourly_rate,
    baseMonthlySalary: row.base_monthly_salary,
    serviceRateOverrides: row.service_rate_overrides ?? {},
    sameDayCancelCutoffTime: row.same_day_cancel_cutoff_time,
    cancelPayRate: row.cancel_pay_rate,
    noShowPayRate: row.no_show_pay_rate,
    fixedStandbyAllowance: row.fixed_standby_allowance,
    makeupOffsetEnabled: row.makeup_offset_enabled,
    requireNoteApproval: row.require_note_approval,
    closingDay: row.closing_day,
    paydayDay: row.payday_day,
    paydayMonthOffset: row.payday_month_offset,
    defaultPeriodAxis: row.default_period_axis,
    waitingDeductionMinutes: row.waiting_deduction_minutes,
    breakDeductionMinutes: row.break_deduction_minutes,
    deductSessionOverlapFromHourly: row.deduct_session_overlap_from_hourly,
    customItems: Array.isArray(row.custom_items) ? row.custom_items : [],
    allowManagerClose: row.allow_manager_close,
    note: row.note ?? "",
    createdAt: row.created_at,
  };
}

function mapStaffProfile(row: RawStaffProfile): StaffPayrollProfile {
  return {
    id: row.id,
    staffId: row.staff_id,
    version: row.version,
    effectiveFrom: row.effective_from,
    payMode: row.pay_mode,
    sessionUnitAmount: row.session_unit_amount,
    centerSharePercent: row.center_share_percent,
    therapistSharePercent: row.therapist_share_percent,
    hourlyRate: row.hourly_rate,
    baseMonthlySalary: row.base_monthly_salary,
    cancelPayRate: row.cancel_pay_rate,
    noShowPayRate: row.no_show_pay_rate,
    customItems: Array.isArray(row.custom_items) ? row.custom_items : [],
    note: row.note ?? "",
    createdAt: row.created_at,
  };
}

const FALLBACK_POLICY: PayrollPolicy = {
  id: "",
  version: 0,
  effectiveFrom: "2026-01-01",
  payMode: "per_session",
  defaultSessionUnitAmount: 25000,
  centerSharePercent: 50,
  therapistSharePercent: 50,
  hourlyRate: 15000,
  baseMonthlySalary: 0,
  serviceRateOverrides: {},
  sameDayCancelCutoffTime: "00:00",
  cancelPayRate: 50,
  noShowPayRate: 50,
  fixedStandbyAllowance: 0,
  makeupOffsetEnabled: true,
  requireNoteApproval: false,
  closingDay: 0,
  paydayDay: 10,
  paydayMonthOffset: 1,
  defaultPeriodAxis: "attribution",
  waitingDeductionMinutes: 0,
  breakDeductionMinutes: 0,
  deductSessionOverlapFromHourly: true,
  customItems: [],
  allowManagerClose: false,
  note: "임시 기본값 프리셋",
};

export async function getEffectivePolicyOnDate(db: Db, onDate: string): Promise<PayrollPolicy> {
  const result = await db.query<RawPolicy>(
    `${POLICY_SELECT}
     WHERE effective_from <= $1::date
     ORDER BY effective_from DESC, version DESC
     LIMIT 1`,
    [onDate],
  );
  if (result.rows[0]) return mapPolicy(result.rows[0]);
  const fallback = await db.query<RawPolicy>(
    `${POLICY_SELECT} ORDER BY effective_from ASC, version ASC LIMIT 1`,
  );
  return fallback.rows[0] ? mapPolicy(fallback.rows[0]) : FALLBACK_POLICY;
}

export async function getEffectiveStaffProfileOnDate(
  db: Db,
  staffId: string,
  onDate: string,
): Promise<StaffPayrollProfile | null> {
  const result = await db.query<RawStaffProfile>(
    `${STAFF_PROFILE_SELECT}
     WHERE staff_id = $1 AND effective_from <= $2::date
     ORDER BY effective_from DESC, version DESC
     LIMIT 1`,
    [staffId, onDate],
  );
  return result.rows[0] ? mapStaffProfile(result.rows[0]) : null;
}

export async function getPayrollSettingsData(session: Session): Promise<{
  policies: PayrollPolicy[];
  currentPolicy: PayrollPolicy;
  staffMembers: PayrollStaffMember[];
  staffProfiles: (StaffPayrollProfile & { staffName: string })[];
  serviceTypes: { code: string; name: string; unitPrice: number }[];
}> {
  return withSession(session, async (db) => {
    const today = kstDateParts(new Date()).dateKey;
    const policiesRes = await db.query<RawPolicy>(
      `${POLICY_SELECT} ORDER BY effective_from DESC, version DESC`,
    );
    const policies = policiesRes.rows.map(mapPolicy);
    const currentPolicy =
      policies.find((item) => item.effectiveFrom <= today) ?? policies[0] ?? FALLBACK_POLICY;

    const staffRes = await db.query<{
      user_id: string;
      staff_id: string | null;
      name: string;
      role: string;
    }>(
      `SELECT u.id AS user_id, s.id AS staff_id, u.name, tm.role::text AS role
       FROM users u
       JOIN tenant_members tm
         ON tm.user_id = u.id AND tm.tenant_id = u.tenant_id AND tm.status = 'active'
       LEFT JOIN staff s ON s.user_id = u.id AND s.tenant_id = u.tenant_id
       WHERE tm.role IN ('therapist', 'manager', 'owner')
       ORDER BY (tm.role = 'therapist') DESC, u.name`,
    );

    const profilesRes = await db.query<RawStaffProfile & { staff_name: string }>(
      `SELECT
         p.id, p.staff_id, p.version, to_char(p.effective_from, 'YYYY-MM-DD') AS effective_from,
         p.pay_mode, p.session_unit_amount, p.center_share_percent, p.therapist_share_percent,
         p.hourly_rate, p.base_monthly_salary, p.cancel_pay_rate, p.no_show_pay_rate,
         p.custom_items, p.note, p.created_at,
         u.name AS staff_name
       FROM staff_payroll_profiles p
       JOIN users u ON u.id = p.staff_id AND u.tenant_id = p.tenant_id
       ORDER BY u.name, p.effective_from DESC, p.version DESC`,
    );

    const servicesRes = await db.query<{ code: string; name: string; unit_price: number | null }>(
      `SELECT st.code, st.name, pv.unit_price
       FROM service_types st
       LEFT JOIN LATERAL (
         SELECT v.unit_price
         FROM service_profile_versions v
         WHERE v.service_type_id = st.id AND v.tenant_id = st.tenant_id
           AND v.effective_from <= $1::date
         ORDER BY v.effective_from DESC, v.version DESC
         LIMIT 1
       ) pv ON true
       WHERE st.active
       ORDER BY st.sort_order, st.name`,
      [today],
    );

    return {
      policies,
      currentPolicy,
      staffMembers: staffRes.rows.map((row) => ({
        userId: row.user_id,
        staffId: row.staff_id,
        name: row.name,
        role: row.role,
      })),
      staffProfiles: profilesRes.rows.map((row) => ({
        ...mapStaffProfile(row),
        staffName: row.staff_name,
      })),
      serviceTypes: servicesRes.rows.map((row) => ({
        code: row.code,
        name: row.name,
        unitPrice: row.unit_price ?? 0,
      })),
    };
  });
}

async function queryPeriodEvents(db: Db, monthStart: string): Promise<PayrollEventRecord[]> {
  const result = await db.query<{
    id: string;
    staff_id: string;
    staff_name: string;
    appointment_id: string | null;
    client_name: string | null;
    kind: PayrollEventKind;
    pay_period: string;
    attribution_period: string;
    quantity: string | null;
    unit_amount: number | null;
    settled_amount: number;
    offset_of_event_id: string | null;
    original_staff_id: string | null;
    original_staff_name: string | null;
    policy_snapshot: Record<string, unknown> | null;
    explanation: string;
    note_warning: string | null;
    created_at: Date;
    updated_at: Date;
  }>(
    `SELECT
       e.id, e.staff_id, u.name AS staff_name,
       e.appointment_id, c.name AS client_name,
       e.kind,
       to_char(e.pay_period, 'YYYY-MM-DD') AS pay_period,
       to_char(e.attribution_period, 'YYYY-MM-DD') AS attribution_period,
       e.quantity::text AS quantity,
       e.unit_amount, e.settled_amount,
       e.offset_of_event_id, e.original_staff_id,
       ou.name AS original_staff_name,
       e.policy_snapshot, e.explanation, e.note_warning,
       e.created_at, e.updated_at
     FROM payroll_events e
     JOIN users u ON u.id = e.staff_id AND u.tenant_id = e.tenant_id
     LEFT JOIN appointments a ON a.id = e.appointment_id AND a.tenant_id = e.tenant_id
     LEFT JOIN clients c ON c.id = a.client_id AND c.tenant_id = a.tenant_id
     LEFT JOIN users ou ON ou.id = e.original_staff_id AND ou.tenant_id = e.tenant_id
     WHERE e.attribution_period = $1::date OR e.pay_period = $1::date
     ORDER BY u.name, e.created_at DESC`,
    [monthStart],
  );

  return result.rows.map((row) => ({
    id: row.id,
    staffId: row.staff_id,
    staffName: row.staff_name,
    appointmentId: row.appointment_id,
    clientName: row.client_name,
    kind: row.kind,
    payPeriod: row.pay_period,
    attributionPeriod: row.attribution_period,
    quantity: row.quantity !== null ? Number(row.quantity) : null,
    unitAmount: row.unit_amount,
    settledAmount: row.settled_amount,
    offsetOfEventId: row.offset_of_event_id,
    originalStaffId: row.original_staff_id,
    originalStaffName: row.original_staff_name,
    policySnapshot: row.policy_snapshot ?? {},
    explanation: row.explanation,
    noteWarning: row.note_warning,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

async function queryPeriodRow(db: Db, monthStart: string): Promise<PayrollPeriodRow> {
  const result = await db.query<{
    id: string;
    period: string;
    status: PayrollPeriodStatus;
    policy_version_id: string | null;
    closed_by_name: string | null;
    closed_at: Date | null;
    reopened_by_name: string | null;
    reopened_at: Date | null;
    note: string | null;
  }>(
    `SELECT
       pp.id, to_char(pp.period, 'YYYY-MM-DD') AS period, pp.status, pp.policy_version_id,
       cb.name AS closed_by_name, pp.closed_at,
       rb.name AS reopened_by_name, pp.reopened_at, pp.note
     FROM payroll_periods pp
     LEFT JOIN users cb ON cb.id = pp.closed_by AND cb.tenant_id = pp.tenant_id
     LEFT JOIN users rb ON rb.id = pp.reopened_by AND rb.tenant_id = pp.tenant_id
     WHERE pp.period = $1::date
     LIMIT 1`,
    [monthStart],
  );
  const row = result.rows[0];
  if (!row) {
    return {
      id: null,
      period: monthStart,
      status: "open",
      policyVersionId: null,
      closedByName: null,
      closedAt: null,
      reopenedByName: null,
      reopenedAt: null,
      note: null,
    };
  }
  return {
    id: row.id,
    period: row.period,
    status: row.status,
    policyVersionId: row.policy_version_id,
    closedByName: row.closed_by_name,
    closedAt: row.closed_at,
    reopenedByName: row.reopened_by_name,
    reopenedAt: row.reopened_at,
    note: row.note,
  };
}

export async function syncPeriodEventsInTx(
  db: Db,
  session: Session,
  month: string,
): Promise<{ createdCount: number; offsetCount: number; heldCount: number }> {
  const { start, next } = monthBounds(month);
  const periodRow = await queryPeriodRow(db, start);
  if (periodRow.status === "closed") {
    throw new Error("CLOSED_PERIOD");
  }

  const monthPolicy = await getEffectivePolicyOnDate(db, start);
  if (!periodRow.id) {
    await db.query(
      `INSERT INTO payroll_periods (tenant_id, period, status, policy_version_id)
       VALUES ($1, $2::date, 'open', $3)
       ON CONFLICT (tenant_id, period) DO NOTHING`,
      [session.tenantId, start, monthPolicy.id || null],
    );
  }

  const appointmentsRes = await db.query<{
    id: string;
    start_at: Date;
    end_at: Date;
    kind: "regular" | "single" | "makeup";
    status: "done" | "canceled" | "no_show";
    makeup_for_id: string | null;
    staff_user_id: string;
    client_name: string;
    note_status: string | null;
    service_code: string | null;
    service_unit_price: number | null;
    payment_month: string | null;
  }>(
    `SELECT
       a.id, a.start_at, a.end_at, a.kind, a.status, a.makeup_for_id,
       s.user_id AS staff_user_id,
       c.name AS client_name,
       n.status::text AS note_status,
       st.code AS service_code,
       pv.unit_price AS service_unit_price,
       to_char(pm.billing_month, 'YYYY-MM-DD') AS payment_month
     FROM appointments a
     JOIN staff s ON s.id = a.staff_id AND s.tenant_id = a.tenant_id
     JOIN clients c ON c.id = a.client_id AND c.tenant_id = a.tenant_id
     LEFT JOIN session_notes n ON n.appointment_id = a.id AND n.tenant_id = a.tenant_id
     LEFT JOIN client_service_registrations r
       ON r.id = a.service_registration_id AND r.tenant_id = a.tenant_id
     LEFT JOIN service_types st ON st.id = r.service_type_id AND st.tenant_id = r.tenant_id
     LEFT JOIN LATERAL (
       SELECT v.unit_price
       FROM service_profile_versions v
       WHERE v.service_type_id = st.id AND v.tenant_id = st.tenant_id
         AND v.effective_from <= (a.start_at AT TIME ZONE 'Asia/Seoul')::date
       ORDER BY v.effective_from DESC, v.version DESC
       LIMIT 1
     ) pv ON true
     LEFT JOIN LATERAL (
       SELECT p.billing_month
       FROM payments p
       WHERE p.appointment_id = a.id AND p.tenant_id = a.tenant_id
       ORDER BY p.paid_on DESC, p.created_at DESC
       LIMIT 1
     ) pm ON true
     WHERE a.status IN ('done', 'canceled', 'no_show')
       AND (a.start_at AT TIME ZONE 'Asia/Seoul')::date >= $1::date
       AND (a.start_at AT TIME ZONE 'Asia/Seoul')::date < $2::date
     ORDER BY a.start_at`,
    [start, next],
  );

  let createdCount = 0;
  let offsetCount = 0;
  let heldCount = 0;
  const sessionMinutesByStaff = new Map<string, number>();

  for (const appt of appointmentsRes.rows) {
    const apptDate = kstDateParts(appt.start_at).dateKey;
    const policy = await getEffectivePolicyOnDate(db, apptDate);
    const profile = await getEffectiveStaffProfileOnDate(db, appt.staff_user_id, apptDate);
    const config = resolveStaffPayrollConfig(policy, profile);

    if (appt.status === "done") {
      const mins = Math.max(0, Math.round((appt.end_at.getTime() - appt.start_at.getTime()) / 60000));
      sessionMinutesByStaff.set(
        appt.staff_user_id,
        (sessionMinutesByStaff.get(appt.staff_user_id) ?? 0) + mins,
      );
    }

    const calc = calculateSessionEvent({
      config,
      appointmentStatus: appt.status,
      appointmentKind: appt.kind,
      clientName: appt.client_name,
      serviceCode: appt.service_code,
      serviceUnitPrice: appt.service_unit_price,
      noteApproved: appt.note_status === "approved",
      sessionStartAt: appt.start_at,
      canceledAt: appt.start_at,
    });
    if (!calc) continue;

    if (calc.heldByNoteApproval) {
      heldCount += 1;
      continue;
    }

    const payPeriod = appt.payment_month ?? start;
    const inserted = await db.query<{ id: string }>(
      `INSERT INTO payroll_events
         (tenant_id, staff_id, appointment_id, kind, pay_period, attribution_period,
          quantity, unit_amount, settled_amount, policy_snapshot, explanation, note_warning, created_by)
       VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, $8, $9, $10::jsonb, $11, $12, $13)
       ON CONFLICT (tenant_id, appointment_id, kind)
         WHERE appointment_id IS NOT NULL
           AND kind IN ('session', 'cancel', 'no_show', 'makeup', 'substitute', 'handover')
       DO NOTHING
       RETURNING id`,
      [
        session.tenantId,
        appt.staff_user_id,
        appt.id,
        calc.kind,
        payPeriod,
        start,
        calc.quantity,
        calc.unitAmount,
        calc.settledAmount,
        JSON.stringify(calc.policySnapshot),
        calc.explanation,
        calc.noteWarning,
        session.userId,
      ],
    );
    if (inserted.rowCount && inserted.rowCount > 0) createdCount += 1;

    // PE-02: if makeup completed, offset prior cancel/no_show allowance for the source appointment once.
    if (appt.kind === "makeup" && appt.status === "done" && appt.makeup_for_id && config.makeupOffsetEnabled) {
      const sourceCancel = await db.query<{ id: string; settled_amount: number }>(
        `SELECT e.id, e.settled_amount
         FROM payroll_events e
         WHERE e.appointment_id = $1
           AND e.staff_id = $2
           AND e.kind IN ('cancel', 'no_show')
           AND e.settled_amount > 0
           AND NOT EXISTS (
             SELECT 1 FROM payroll_events o WHERE o.offset_of_event_id = e.id
           )
         LIMIT 1`,
        [appt.makeup_for_id, appt.staff_user_id],
      );
      const cancelRow = sourceCancel.rows[0];
      if (cancelRow) {
        const offset = calculateMakeupOffset({
          cancelEventId: cancelRow.id,
          cancelSettledAmount: cancelRow.settled_amount,
          makeupDateLabel: apptDate.slice(5).replace("-", "/"),
        });
        const offsetInserted = await db.query(
          `INSERT INTO payroll_events
             (tenant_id, staff_id, appointment_id, kind, pay_period, attribution_period,
              quantity, unit_amount, settled_amount, offset_of_event_id, policy_snapshot, explanation, created_by)
           VALUES ($1, $2, $3, 'adjustment', $4::date, $5::date, 1, $6, $6, $7, $8::jsonb, $9, $10)
           ON CONFLICT (offset_of_event_id) WHERE offset_of_event_id IS NOT NULL DO NOTHING`,
          [
            session.tenantId,
            appt.staff_user_id,
            appt.id,
            payPeriod,
            start,
            offset.settledAmount,
            offset.offsetOfEventId,
            JSON.stringify({ ...calc.policySnapshot, rule: "PE-02" }),
            offset.explanation,
            session.userId,
          ],
        );
        if (offsetInserted.rowCount && offsetInserted.rowCount > 0) offsetCount += 1;
      }
    }
  }

  // Hourly, fixed base salary (mixed), and custom items per active therapist
  const therapists = await db.query<{ user_id: string }>(
    `SELECT u.id AS user_id
     FROM users u
     JOIN tenant_members tm
       ON tm.user_id = u.id AND tm.tenant_id = u.tenant_id AND tm.status = 'active'
     WHERE tm.role = 'therapist'`,
  );

  for (const therapist of therapists.rows) {
    const profile = await getEffectiveStaffProfileOnDate(db, therapist.user_id, start);
    const config = resolveStaffPayrollConfig(monthPolicy, profile);

    if ((config.payMode === "hourly" || config.payMode === "mixed") && config.hourlyRate > 0) {
      const existingHourly = await db.query(
        `SELECT 1 FROM payroll_events
         WHERE staff_id = $1 AND attribution_period = $2::date AND kind = 'hourly'
         LIMIT 1`,
        [therapist.user_id, start],
      );
      if (!existingHourly.rowCount) {
        const attRes = await db.query<{
          id: string;
          staff_id: string;
          shift_id: string | null;
          kind: "in" | "out";
          occurred_at: Date;
          source: AttendanceSource;
          confidence: string | null;
          verified: boolean;
          adjust_reason: string | null;
        }>(
          `SELECT id, staff_id, shift_id, kind, occurred_at, source, confidence::text, verified, adjust_reason
           FROM work_attendance
           WHERE staff_id = $1
             AND (occurred_at AT TIME ZONE 'Asia/Seoul')::date >= $2::date
             AND (occurred_at AT TIME ZONE 'Asia/Seoul')::date < $3::date
           ORDER BY occurred_at`,
          [therapist.user_id, start, next],
        );
        const shiftRes = await db.query<{
          id: string;
          staff_id: string;
          starts_at: Date;
          ends_at: Date;
        }>(
          `SELECT id, staff_id, starts_at, ends_at
           FROM staff_shifts
           WHERE staff_id = $1
             AND (starts_at AT TIME ZONE 'Asia/Seoul')::date >= $2::date
             AND (starts_at AT TIME ZONE 'Asia/Seoul')::date < $3::date`,
          [therapist.user_id, start, next],
        );
        const hourly = calculateHourlyWork({
          attendance: attRes.rows.map((row) => ({
            id: row.id,
            staffId: row.staff_id,
            shiftId: row.shift_id,
            kind: row.kind,
            occurredAt: row.occurred_at,
            source: row.source,
            confidence: row.confidence !== null ? Number(row.confidence) : null,
            verified: row.verified,
            adjustReason: row.adjust_reason,
          })),
          shifts: shiftRes.rows.map((row) => ({
            id: row.id,
            staffId: row.staff_id,
            startsAt: row.starts_at,
            endsAt: row.ends_at,
          })),
          sessionMinutesInPeriod: sessionMinutesByStaff.get(therapist.user_id) ?? 0,
          config,
        });
        if (hourly.amount > 0) {
          await db.query(
            `INSERT INTO payroll_events
               (tenant_id, staff_id, kind, pay_period, attribution_period,
                quantity, unit_amount, settled_amount, policy_snapshot, explanation, created_by)
             VALUES ($1, $2, 'hourly', $3::date, $3::date, $4, $5, $6, $7::jsonb, $8, $9)`,
            [
              session.tenantId,
              therapist.user_id,
              start,
              hourly.hours,
              config.hourlyRate,
              hourly.amount,
              JSON.stringify({
                policyVersion: config.policyVersion,
                profileVersion: config.profileVersion,
                payMode: config.payMode,
                hourlyRate: config.hourlyRate,
                waitingDeductionMinutes: config.waitingDeductionMinutes,
                breakDeductionMinutes: config.breakDeductionMinutes,
                deductSessionOverlapFromHourly: config.deductSessionOverlapFromHourly,
              }),
              hourly.explanation,
              session.userId,
            ],
          );
          createdCount += 1;
        }
      }
    }

    if (config.payMode === "mixed" && config.baseMonthlySalary > 0) {
      const existingBase = await db.query(
        `SELECT 1 FROM payroll_events
         WHERE staff_id = $1 AND attribution_period = $2::date
           AND policy_snapshot->>'autoTag' = 'base_salary'
         LIMIT 1`,
        [therapist.user_id, start],
      );
      if (!existingBase.rowCount) {
        await db.query(
          `INSERT INTO payroll_events
             (tenant_id, staff_id, kind, pay_period, attribution_period,
              quantity, unit_amount, settled_amount, policy_snapshot, explanation, created_by)
           VALUES ($1, $2, 'adjustment', $3::date, $3::date, 1, $4, $4, $5::jsonb, $6, $7)`,
          [
            session.tenantId,
            therapist.user_id,
            start,
            config.baseMonthlySalary,
            JSON.stringify({ autoTag: "base_salary", policyVersion: config.policyVersion }),
            `혼합제 고정급 ${formatKrwPlain(config.baseMonthlySalary)}`,
            session.userId,
          ],
        );
        createdCount += 1;
      }
    }

    for (const item of config.customItems) {
      if (item.defaultAmount <= 0) continue;
      const autoTag = `custom:${item.code}:${item.label}`;
      const existingCustom = await db.query(
        `SELECT 1 FROM payroll_events
         WHERE staff_id = $1 AND attribution_period = $2::date
           AND policy_snapshot->>'autoTag' = $3
         LIMIT 1`,
        [therapist.user_id, start, autoTag],
      );
      if (!existingCustom.rowCount) {
        const signed = item.kind === "deduction" ? -item.defaultAmount : item.defaultAmount;
        await db.query(
          `INSERT INTO payroll_events
             (tenant_id, staff_id, kind, pay_period, attribution_period,
              quantity, unit_amount, settled_amount, policy_snapshot, explanation, created_by)
           VALUES ($1, $2, 'adjustment', $3::date, $3::date, 1, $4, $4, $5::jsonb, $6, $7)`,
          [
            session.tenantId,
            therapist.user_id,
            start,
            signed,
            JSON.stringify({
              autoTag,
              customKind: item.kind,
              policyVersion: config.policyVersion,
            }),
            `커스텀 항목(${item.label}) ${formatKrwPlain(signed)}${item.note ? ` · ${item.note}` : ""}`,
            session.userId,
          ],
        );
        createdCount += 1;
      }
    }
  }

  return { createdCount, offsetCount, heldCount };
}

export async function getPayrollOverview(
  session: Session,
  month: string,
  options: { logView?: boolean } = {},
): Promise<PayrollOverview> {
  const { start, next } = monthBounds(month);
  return withSession(session, async (db) => {
    const period = await queryPeriodRow(db, start);
    const policy = await getEffectivePolicyOnDate(db, start);
    const scheduleDates = calculatePeriodScheduleDates(
      month,
      policy.closingDay,
      policy.paydayDay,
      policy.paydayMonthOffset,
    );

    const staffRes = await db.query<{
      user_id: string;
      staff_id: string | null;
      name: string;
      role: string;
    }>(
      `SELECT u.id AS user_id, s.id AS staff_id, u.name, tm.role::text AS role
       FROM users u
       JOIN tenant_members tm
         ON tm.user_id = u.id AND tm.tenant_id = u.tenant_id AND tm.status = 'active'
       LEFT JOIN staff s ON s.user_id = u.id AND s.tenant_id = u.tenant_id
       WHERE tm.role IN ('therapist', 'manager', 'owner')
       ORDER BY (tm.role = 'therapist') DESC, u.name`,
    );
    const staffMembers: PayrollStaffMember[] = staffRes.rows.map((row) => ({
      userId: row.user_id,
      staffId: row.staff_id,
      name: row.name,
      role: row.role,
    }));

    const events = await queryPeriodEvents(db, start);

    const statementsRes = await db.query<{
      id: string;
      period_id: string;
      period: string;
      staff_id: string;
      staff_name: string;
      total_amount: number;
      gross_amount: number;
      external_deduction_amount: number;
      external_deduction_note: string;
      net_reference_amount: number;
      breakdown: DualAxisSummary & { eventCount?: number };
      issued_at: Date;
    }>(
      `SELECT
         ps.id, ps.period_id, to_char(pp.period, 'YYYY-MM-DD') AS period,
         ps.staff_id, u.name AS staff_name,
         ps.total_amount, ps.gross_amount, ps.external_deduction_amount,
         ps.external_deduction_note, ps.net_reference_amount, ps.breakdown, ps.issued_at
       FROM payroll_statements ps
       JOIN payroll_periods pp ON pp.id = ps.period_id AND pp.tenant_id = ps.tenant_id
       JOIN users u ON u.id = ps.staff_id AND u.tenant_id = ps.tenant_id
       WHERE pp.period = $1::date
       ORDER BY u.name`,
      [start],
    );
    const statements: PayrollStatementRecord[] = statementsRes.rows.map((row) => ({
      id: row.id,
      periodId: row.period_id,
      period: row.period,
      staffId: row.staff_id,
      staffName: row.staff_name,
      totalAmount: row.total_amount,
      grossAmount: row.gross_amount,
      externalDeductionAmount: row.external_deduction_amount,
      externalDeductionNote: row.external_deduction_note,
      netReferenceAmount: row.net_reference_amount,
      breakdown: row.breakdown,
      issuedAt: row.issued_at,
    }));

    const disputesRes = await db.query<{
      id: string;
      staff_id: string;
      staff_name: string;
      period_id: string | null;
      period: string | null;
      event_id: string | null;
      event_explanation: string | null;
      body: string;
      status: DisputeStatus;
      resolution: string | null;
      resolved_by_name: string | null;
      created_at: Date;
      resolved_at: Date | null;
    }>(
      `SELECT
         d.id, d.staff_id, u.name AS staff_name,
         d.period_id, to_char(pp.period, 'YYYY-MM-DD') AS period,
         d.event_id, e.explanation AS event_explanation,
         d.body, d.status, d.resolution, ru.name AS resolved_by_name,
         d.created_at, d.resolved_at
       FROM payroll_disputes d
       JOIN users u ON u.id = d.staff_id AND u.tenant_id = d.tenant_id
       LEFT JOIN payroll_periods pp ON pp.id = d.period_id AND pp.tenant_id = d.tenant_id
       LEFT JOIN payroll_events e ON e.id = d.event_id AND e.tenant_id = d.tenant_id
       LEFT JOIN users ru ON ru.id = d.resolved_by AND ru.tenant_id = d.tenant_id
       ORDER BY (d.status = 'open') DESC, d.created_at DESC
       LIMIT 50`,
    );
    const disputes: PayrollDisputeRecord[] = disputesRes.rows.map((row) => ({
      id: row.id,
      staffId: row.staff_id,
      staffName: row.staff_name,
      periodId: row.period_id,
      period: row.period,
      eventId: row.event_id,
      eventExplanation: row.event_explanation,
      body: row.body,
      status: row.status,
      resolution: row.resolution,
      resolvedByName: row.resolved_by_name,
      createdAt: row.created_at,
      resolvedAt: row.resolved_at,
    }));

    const shiftsRes = await db.query<{
      id: string;
      staff_id: string;
      staff_name: string;
      starts_at: Date;
      ends_at: Date;
      kind: ShiftKind;
      note: string | null;
    }>(
      `SELECT sh.id, sh.staff_id, u.name AS staff_name, sh.starts_at, sh.ends_at, sh.kind, sh.note
       FROM staff_shifts sh
       JOIN users u ON u.id = sh.staff_id AND u.tenant_id = sh.tenant_id
       WHERE (sh.starts_at AT TIME ZONE 'Asia/Seoul')::date >= $1::date
         AND (sh.starts_at AT TIME ZONE 'Asia/Seoul')::date < $2::date
       ORDER BY sh.starts_at DESC`,
      [start, next],
    );
    const shifts: StaffShiftRecord[] = shiftsRes.rows.map((row) => ({
      id: row.id,
      staffId: row.staff_id,
      staffName: row.staff_name,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      kind: row.kind,
      note: row.note,
    }));

    const attendanceRes = await db.query<{
      id: string;
      staff_id: string;
      staff_name: string;
      shift_id: string | null;
      kind: "in" | "out";
      occurred_at: Date;
      source: AttendanceSource;
      confidence: string | null;
      device_id: string | null;
      verified: boolean;
      adjusted_by_name: string | null;
      adjust_reason: string | null;
    }>(
      `SELECT
         wa.id, wa.staff_id, u.name AS staff_name, wa.shift_id, wa.kind, wa.occurred_at,
         wa.source, wa.confidence::text, wa.device_id, wa.verified,
         au.name AS adjusted_by_name, wa.adjust_reason
       FROM work_attendance wa
       JOIN users u ON u.id = wa.staff_id AND u.tenant_id = wa.tenant_id
       LEFT JOIN users au ON au.id = wa.adjusted_by AND au.tenant_id = wa.tenant_id
       WHERE (wa.occurred_at AT TIME ZONE 'Asia/Seoul')::date >= $1::date
         AND (wa.occurred_at AT TIME ZONE 'Asia/Seoul')::date < $2::date
       ORDER BY wa.occurred_at DESC`,
      [start, next],
    );
    const attendance: AttendanceRecord[] = attendanceRes.rows.map((row) => ({
      id: row.id,
      staffId: row.staff_id,
      staffName: row.staff_name,
      shiftId: row.shift_id,
      kind: row.kind,
      occurredAt: row.occurred_at,
      source: row.source,
      confidence: row.confidence !== null ? Number(row.confidence) : null,
      deviceId: row.device_id,
      verified: row.verified,
      adjustedByName: row.adjusted_by_name,
      adjustReason: row.adjust_reason,
    }));

    const anomalies: AttendanceAnomaly[] = [];
    const staffIdsForAnomalies = new Set(attendance.map((item) => item.staffId));
    for (const staffId of staffIdsForAnomalies) {
      const profile = await getEffectiveStaffProfileOnDate(db, staffId, start);
      const config = resolveStaffPayrollConfig(policy, profile);
      const staffAtt: AttendanceLogInput[] = attendance
        .filter((a) => a.staffId === staffId)
        .map((a) => ({
          id: a.id,
          staffId: a.staffId,
          shiftId: a.shiftId,
          kind: a.kind,
          occurredAt: a.occurredAt,
          source: a.source,
          confidence: a.confidence,
          verified: a.verified,
          adjustReason: a.adjustReason,
        }));
      const staffShifts = shifts
        .filter((s) => s.staffId === staffId)
        .map((s) => ({ id: s.id, staffId: s.staffId, startsAt: s.startsAt, endsAt: s.endsAt }));
      const work = calculateHourlyWork({
        attendance: staffAtt,
        shifts: staffShifts,
        sessionMinutesInPeriod: 0,
        config,
      });
      anomalies.push(...work.anomalies);
    }

    const heldAppointments: HeldAppointmentNote[] = [];
    if (policy.requireNoteApproval) {
      const heldRes = await db.query<{
        id: string;
        start_at: Date;
        staff_user_id: string;
        staff_name: string;
        client_name: string;
        service_code: string | null;
        unit_price: number | null;
      }>(
        `SELECT a.id, a.start_at, s.user_id AS staff_user_id, u.name AS staff_name,
                c.name AS client_name, st.code AS service_code, pv.unit_price
         FROM appointments a
         JOIN staff s ON s.id = a.staff_id AND s.tenant_id = a.tenant_id
         JOIN users u ON u.id = s.user_id AND u.tenant_id = a.tenant_id
         JOIN clients c ON c.id = a.client_id AND c.tenant_id = a.tenant_id
         LEFT JOIN session_notes n ON n.appointment_id = a.id AND n.tenant_id = a.tenant_id
         LEFT JOIN client_service_registrations r
           ON r.id = a.service_registration_id AND r.tenant_id = a.tenant_id
         LEFT JOIN service_types st ON st.id = r.service_type_id AND st.tenant_id = r.tenant_id
         LEFT JOIN LATERAL (
           SELECT v.unit_price FROM service_profile_versions v
           WHERE v.service_type_id = st.id AND v.tenant_id = st.tenant_id
             AND v.effective_from <= (a.start_at AT TIME ZONE 'Asia/Seoul')::date
           ORDER BY v.effective_from DESC, v.version DESC LIMIT 1
         ) pv ON true
         WHERE a.status = 'done'
           AND (n.id IS NULL OR n.status <> 'approved')
           AND (a.start_at AT TIME ZONE 'Asia/Seoul')::date >= $1::date
           AND (a.start_at AT TIME ZONE 'Asia/Seoul')::date < $2::date
         ORDER BY a.start_at`,
        [start, next],
      );
      for (const row of heldRes.rows) {
        const profile = await getEffectiveStaffProfileOnDate(db, row.staff_user_id, start);
        const config = resolveStaffPayrollConfig(policy, profile);
        const calc = calculateSessionEvent({
          config: { ...config, requireNoteApproval: false },
          appointmentStatus: "done",
          appointmentKind: "regular",
          clientName: row.client_name,
          serviceCode: row.service_code,
          serviceUnitPrice: row.unit_price,
          noteApproved: true,
          sessionStartAt: row.start_at,
        });
        heldAppointments.push({
          appointmentId: row.id,
          staffId: row.staff_user_id,
          staffName: row.staff_name,
          clientName: row.client_name,
          startAt: row.start_at,
          expectedAmount: calc?.settledAmount ?? 0,
        });
      }
    }

    const statementByStaff = new Map(statements.map((st) => [st.staffId, st]));
    const therapistIds = new Set<string>([
      ...staffMembers.filter((m) => m.role === "therapist").map((m) => m.userId),
      ...events.map((e) => e.staffId),
      ...statements.map((s) => s.staffId),
    ]);
    const nameByUser = new Map(staffMembers.map((m) => [m.userId, m.name]));

    const staffSummaries: StaffPayrollSummary[] = [];
    for (const staffId of therapistIds) {
      const staffEvents = events.filter((e) => e.staffId === staffId);
      const profile = await getEffectiveStaffProfileOnDate(db, staffId, start);
      const config = resolveStaffPayrollConfig(policy, profile);
      const staffName =
        nameByUser.get(staffId) ??
        staffEvents[0]?.staffName ??
        statementByStaff.get(staffId)?.staffName ??
        "치료사";
      staffSummaries.push({
        staffId,
        staffName,
        payMode: config.payMode,
        summary: summarizeDualAxis(staffEvents, month),
        events: staffEvents,
        noteWarningCount: staffEvents.filter((e) => Boolean(e.noteWarning)).length,
        statement: statementByStaff.get(staffId) ?? null,
      });
    }
    staffSummaries.sort((a, b) => a.staffName.localeCompare(b.staffName, "ko"));

    const exceptions = events.filter((e) =>
      ["cancel", "no_show", "makeup", "substitute", "handover", "adjustment"].includes(e.kind),
    );

    const auditRes = await db.query<{
      id: string;
      actor_name: string;
      action: string;
      summary: string;
      created_at: Date;
    }>(
      `SELECT id, actor_name, action, summary, created_at
       FROM audit_logs
       WHERE action LIKE 'payroll.%'
       ORDER BY created_at DESC
       LIMIT 20`,
    );

    if (options.logView) {
      await writeAudit(db, session, {
        action: "payroll.overview.view",
        entity: "payroll_period",
        entityId: period.id,
        summary: `급여 현황 열람 (${month})`,
        detail: { month, role: session.role },
      });
    }

    const overallDual = summarizeDualAxis(events, month);
    return {
      month,
      period,
      scheduleDates,
      policy,
      staffMembers,
      staffSummaries,
      events,
      exceptions,
      statements,
      disputes,
      shifts,
      attendance,
      anomalies,
      heldAppointments,
      auditLogs: auditRes.rows.map((row) => ({
        id: row.id,
        actorName: row.actor_name,
        action: row.action,
        summary: row.summary,
        createdAt: row.created_at,
      })),
      totals: {
        attributionTotal: overallDual.attributionTotal,
        payPeriodTotal: overallDual.payPeriodTotal,
        exceptionCount: exceptions.length,
        openDisputeCount: disputes.filter((d) => d.status === "open").length,
        anomalyCount: anomalies.length,
      },
    };
  });
}

export async function getTherapistPayrollView(
  session: Session,
  month: string,
  options: { logView?: boolean } = {},
): Promise<TherapistPayrollView> {
  const { start, next } = monthBounds(month);
  return withSession(session, async (db) => {
    const period = await queryPeriodRow(db, start);
    const policy = await getEffectivePolicyOnDate(db, start);
    const myProfile = await getEffectiveStaffProfileOnDate(db, session.userId, start);
    const config = resolveStaffPayrollConfig(policy, myProfile);
    const scheduleDates = calculatePeriodScheduleDates(
      month,
      policy.closingDay,
      policy.paydayDay,
      policy.paydayMonthOffset,
    );

    const events = await queryPeriodEvents(db, start);
    const summary = summarizeDualAxis(events, month);

    const statementsRes = await db.query<{
      id: string;
      period_id: string;
      period: string;
      staff_id: string;
      staff_name: string;
      total_amount: number;
      gross_amount: number;
      external_deduction_amount: number;
      external_deduction_note: string;
      net_reference_amount: number;
      breakdown: DualAxisSummary & { eventCount?: number };
      issued_at: Date;
    }>(
      `SELECT
         ps.id, ps.period_id, to_char(pp.period, 'YYYY-MM-DD') AS period,
         ps.staff_id, u.name AS staff_name,
         ps.total_amount, ps.gross_amount, ps.external_deduction_amount,
         ps.external_deduction_note, ps.net_reference_amount, ps.breakdown, ps.issued_at
       FROM payroll_statements ps
       JOIN payroll_periods pp ON pp.id = ps.period_id AND pp.tenant_id = ps.tenant_id
       JOIN users u ON u.id = ps.staff_id AND u.tenant_id = ps.tenant_id
       ORDER BY pp.period DESC
       LIMIT 6`,
    );
    const recentStatements: PayrollStatementRecord[] = statementsRes.rows.map((row) => ({
      id: row.id,
      periodId: row.period_id,
      period: row.period,
      staffId: row.staff_id,
      staffName: row.staff_name,
      totalAmount: row.total_amount,
      grossAmount: row.gross_amount,
      externalDeductionAmount: row.external_deduction_amount,
      externalDeductionNote: row.external_deduction_note,
      netReferenceAmount: row.net_reference_amount,
      breakdown: row.breakdown,
      issuedAt: row.issued_at,
    }));
    const currentStatement = recentStatements.find((st) => st.period === start) ?? null;

    const shiftsRes = await db.query<{
      id: string;
      staff_id: string;
      staff_name: string;
      starts_at: Date;
      ends_at: Date;
      kind: ShiftKind;
      note: string | null;
    }>(
      `SELECT sh.id, sh.staff_id, u.name AS staff_name, sh.starts_at, sh.ends_at, sh.kind, sh.note
       FROM staff_shifts sh
       JOIN users u ON u.id = sh.staff_id AND u.tenant_id = sh.tenant_id
       WHERE (sh.starts_at AT TIME ZONE 'Asia/Seoul')::date >= $1::date
         AND (sh.starts_at AT TIME ZONE 'Asia/Seoul')::date < $2::date
       ORDER BY sh.starts_at DESC`,
      [start, next],
    );
    const shifts: StaffShiftRecord[] = shiftsRes.rows.map((row) => ({
      id: row.id,
      staffId: row.staff_id,
      staffName: row.staff_name,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      kind: row.kind,
      note: row.note,
    }));

    const attRes = await db.query<{
      id: string;
      staff_id: string;
      staff_name: string;
      shift_id: string | null;
      kind: "in" | "out";
      occurred_at: Date;
      source: AttendanceSource;
      confidence: string | null;
      device_id: string | null;
      verified: boolean;
      adjusted_by_name: string | null;
      adjust_reason: string | null;
    }>(
      `SELECT
         wa.id, wa.staff_id, u.name AS staff_name, wa.shift_id, wa.kind, wa.occurred_at,
         wa.source, wa.confidence::text, wa.device_id, wa.verified,
         au.name AS adjusted_by_name, wa.adjust_reason
       FROM work_attendance wa
       JOIN users u ON u.id = wa.staff_id AND u.tenant_id = wa.tenant_id
       LEFT JOIN users au ON au.id = wa.adjusted_by AND au.tenant_id = wa.tenant_id
       WHERE (wa.occurred_at AT TIME ZONE 'Asia/Seoul')::date >= $1::date
         AND (wa.occurred_at AT TIME ZONE 'Asia/Seoul')::date < $2::date
       ORDER BY wa.occurred_at DESC`,
      [start, next],
    );
    const attendance: AttendanceRecord[] = attRes.rows.map((row) => ({
      id: row.id,
      staffId: row.staff_id,
      staffName: row.staff_name,
      shiftId: row.shift_id,
      kind: row.kind,
      occurredAt: row.occurred_at,
      source: row.source,
      confidence: row.confidence !== null ? Number(row.confidence) : null,
      deviceId: row.device_id,
      verified: row.verified,
      adjustedByName: row.adjusted_by_name,
      adjustReason: row.adjust_reason,
    }));

    const work = calculateHourlyWork({
      attendance: attendance.map((a) => ({
        id: a.id,
        staffId: a.staffId,
        shiftId: a.shiftId,
        kind: a.kind,
        occurredAt: a.occurredAt,
        source: a.source,
        confidence: a.confidence,
        verified: a.verified,
        adjustReason: a.adjustReason,
      })),
      shifts: shifts.map((s) => ({
        id: s.id,
        staffId: s.staffId,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
      })),
      sessionMinutesInPeriod: 0,
      config,
    });

    const disputesRes = await db.query<{
      id: string;
      staff_id: string;
      staff_name: string;
      period_id: string | null;
      period: string | null;
      event_id: string | null;
      event_explanation: string | null;
      body: string;
      status: DisputeStatus;
      resolution: string | null;
      resolved_by_name: string | null;
      created_at: Date;
      resolved_at: Date | null;
    }>(
      `SELECT
         d.id, d.staff_id, u.name AS staff_name,
         d.period_id, to_char(pp.period, 'YYYY-MM-DD') AS period,
         d.event_id, e.explanation AS event_explanation,
         d.body, d.status, d.resolution, ru.name AS resolved_by_name,
         d.created_at, d.resolved_at
       FROM payroll_disputes d
       JOIN users u ON u.id = d.staff_id AND u.tenant_id = d.tenant_id
       LEFT JOIN payroll_periods pp ON pp.id = d.period_id AND pp.tenant_id = d.tenant_id
       LEFT JOIN payroll_events e ON e.id = d.event_id AND e.tenant_id = d.tenant_id
       LEFT JOIN users ru ON ru.id = d.resolved_by AND ru.tenant_id = d.tenant_id
       ORDER BY d.created_at DESC
       LIMIT 20`,
    );

    if (options.logView) {
      await writeAudit(db, session, {
        action: "payroll.statement.view",
        entity: "payroll_statement",
        entityId: currentStatement?.id ?? period.id,
        summary: `본인 급여 명세 열람 (${month})`,
        detail: { month, staffId: session.userId },
      });
    }

    return {
      month,
      period,
      scheduleDates,
      policy,
      myProfile,
      summary,
      events,
      currentStatement,
      recentStatements,
      shifts,
      attendance,
      anomalies: work.anomalies,
      disputes: disputesRes.rows.map((row) => ({
        id: row.id,
        staffId: row.staff_id,
        staffName: row.staff_name,
        periodId: row.period_id,
        period: row.period,
        eventId: row.event_id,
        eventExplanation: row.event_explanation,
        body: row.body,
        status: row.status,
        resolution: row.resolution,
        resolvedByName: row.resolved_by_name,
        createdAt: row.created_at,
        resolvedAt: row.resolved_at,
      })),
    };
  });
}

export async function getOwnerMonthlyPayrollEstimate(
  session: Session,
  month: string,
): Promise<OwnerPayrollEstimate> {
  const { start } = monthBounds(month);
  return withSession(session, async (db) => {
    const period = await queryPeriodRow(db, start);
    const agg = await db.query<{
      total: number;
      staff_count: number;
      exception_count: number;
    }>(
      `SELECT
         coalesce(sum(settled_amount), 0)::int AS total,
         count(DISTINCT staff_id)::int AS staff_count,
         count(*) FILTER (
           WHERE kind IN ('cancel', 'no_show', 'makeup', 'substitute', 'handover', 'adjustment')
         )::int AS exception_count
       FROM payroll_events
       WHERE attribution_period = $1::date`,
      [start],
    );
    const openDisputes = await db.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM payroll_disputes WHERE status = 'open'",
    );
    const row = agg.rows[0];
    return {
      month,
      totalEstimated: row?.total ?? 0,
      staffCount: row?.staff_count ?? 0,
      exceptionCount: row?.exception_count ?? 0,
      openDisputeCount: openDisputes.rows[0]?.count ?? 0,
      periodStatus: period.status,
    };
  });
}
