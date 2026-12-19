import type { Session } from "./auth";
import {
  DEFAULT_AUDIT_TEMPLATE_CODE,
  getAuditTemplate,
  isAuditTemplateCode,
  type AuditMunicipalityTemplate,
  type AuditTemplateCode,
} from "./audit-templates";
import {
  buildMonthlyRangeUtcBounds,
  calcDurationMinutes,
  summarizeMonthlySessions,
  type MonthlyForm11Summary,
} from "./form11";
import type { GoalScoreEntry } from "./intelligence-rules";
import { withSession } from "./db";
import { normalizeNoteContent, type NoteContent } from "./notes";
import type { AppointmentKind } from "./schedule";
import type {
  SessionSignatureMethod,
  SessionSignaturePair,
  SessionSignatureRow,
  SessionSignerKind,
} from "./session-signatures";

export type AppointmentStatus = "scheduled" | "done" | "no_show" | "canceled";
export type NoteStatus = "draft" | "review" | "approved";
export type RecurrenceRule = {
  frequency: "weekly";
  weekdays: number[];
  until: string;
};

export type RawAppointment = {
  id: string;
  start_at: Date;
  end_at: Date;
  status: AppointmentStatus;
  room: string | null;
  kind: AppointmentKind;
  staff_id: string;
  series_id: string | null;
  recurrence_rule: RecurrenceRule | null;
  makeup_for_id: string | null;
  client_id: string;
  client_name: string;
  client_birth_date: string | null;
  therapist_name: string;
  therapist_birth_date: string | null;
  service_code: string | null;
  service_name: string | null;
  note_id: string | null;
  note_status: NoteStatus | null;
};

export type Appointment = {
  id: string;
  startAt: Date;
  endAt: Date;
  status: AppointmentStatus;
  room: string | null;
  kind: AppointmentKind;
  staffId: string;
  seriesId: string | null;
  recurrenceRule: RecurrenceRule | null;
  makeupForId: string | null;
  clientId: string;
  clientName: string;
  clientBirthDate: string | null;
  therapistName: string;
  therapistBirthDate: string | null;
  serviceCode: string | null;
  serviceName: string | null;
  noteId: string | null;
  noteStatus: NoteStatus | null;
};

export const APPOINTMENT_SELECT = `
  SELECT
    a.id, a.start_at, a.end_at, a.status, a.room, a.kind, a.staff_id, a.series_id,
    a.recurrence_rule, a.makeup_for_id,
    c.id AS client_id, c.name AS client_name,
    to_char(c.birth_date, 'YYYY-MM-DD') AS client_birth_date,
    app.therapist_name_for_appointment(a.id) AS therapist_name,
    to_char(stf.birth_date, 'YYYY-MM-DD') AS therapist_birth_date,
    st.code AS service_code,
    st.name AS service_name,
    n.id AS note_id, n.status AS note_status
  FROM appointments a
  JOIN clients c ON c.id = a.client_id AND c.tenant_id = a.tenant_id
  LEFT JOIN staff stf ON stf.id = a.staff_id AND stf.tenant_id = a.tenant_id
  LEFT JOIN client_service_registrations csr
    ON csr.id = a.service_registration_id AND csr.tenant_id = a.tenant_id
  LEFT JOIN service_types st ON st.id = csr.service_type_id AND st.tenant_id = a.tenant_id
  LEFT JOIN session_notes n ON n.appointment_id = a.id AND n.tenant_id = a.tenant_id
`;

export const mapAppointment = (row: RawAppointment): Appointment => ({
  id: row.id,
  startAt: row.start_at,
  endAt: row.end_at,
  status: row.status,
  room: row.room,
  kind: row.kind,
  staffId: row.staff_id,
  seriesId: row.series_id,
  recurrenceRule: row.recurrence_rule,
  makeupForId: row.makeup_for_id,
  clientId: row.client_id,
  clientName: row.client_name,
  clientBirthDate: row.client_birth_date ?? null,
  therapistName: row.therapist_name,
  therapistBirthDate: row.therapist_birth_date ?? null,
  serviceCode: row.service_code ?? null,
  serviceName: row.service_name ?? null,
  noteId: row.note_id,
  noteStatus: row.note_status,
});

export async function getTodayAppointments(session: Session) {
  return withSession(session, async (db) => {
    const result = await db.query<RawAppointment>(
      `${APPOINTMENT_SELECT}
       WHERE (a.start_at AT TIME ZONE 'Asia/Seoul')::date
             = (now() AT TIME ZONE 'Asia/Seoul')::date
       ORDER BY a.start_at`,
    );
    return result.rows.map(mapAppointment);
  });
}

export async function getMissingNotes(session: Session) {
  if (session.role === "guardian") return [];
  return withSession(session, async (db) => {
    const result = await db.query<RawAppointment>(
      `${APPOINTMENT_SELECT}
       WHERE a.status = 'done'
         AND a.end_at < now()
         AND a.end_at > now() - interval '14 days'
         AND (n.id IS NULL OR n.status <> 'approved')
       ORDER BY a.start_at ASC`,
    );
    return result.rows.map(mapAppointment);
  });
}

export async function getRecentSessions(session: Session, limit = 30) {
  if (session.role === "guardian") return [];
  return withSession(session, async (db) => {
    const result = await db.query<RawAppointment>(
      `${APPOINTMENT_SELECT}
       WHERE a.status = 'done' AND a.end_at < now()
       ORDER BY a.start_at DESC
       LIMIT $1`,
      [Math.min(Math.max(limit, 1), 100)],
    );
    return result.rows.map(mapAppointment);
  });
}

export type ClientSummary = {
  id: string;
  name: string;
  birthDate: string;
  status: string;
  ageGroup: string;
  therapistName: string | null;
  guardianNames: string;
  guardianCount: number;
};

export type ClientListOptions = { q?: string; page?: number; pageSize?: number };
export type ClientListResult = {
  items: ClientSummary[];
  total: number;
  page: number;
  pageSize: number;
};

const CLIENT_SEARCH_WHERE = `
  c.status <> 'closed'
  AND (
    $1 = ''
    OR c.name ILIKE '%' || $1 || '%'
    OR EXISTS (
      SELECT 1
      FROM client_guardians cg
      JOIN guardians gu ON gu.id = cg.guardian_id AND gu.tenant_id = cg.tenant_id
      WHERE cg.client_id = c.id
        AND cg.tenant_id = c.tenant_id
        AND (gu.name ILIKE '%' || $1 || '%' OR COALESCE(gu.phone, '') ILIKE '%' || $1 || '%')
    )
  )
`;

export async function listClients(
  session: Session,
  options: ClientListOptions = {},
): Promise<ClientListResult> {
  const pageSize = Math.min(Math.max(options.pageSize ?? 20, 1), 200);
  const page = Math.max(options.page ?? 1, 1);
  const q = (options.q ?? "").trim().slice(0, 50);

  return withSession(session, async (db) => {
    const totalResult = await db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM clients c WHERE ${CLIENT_SEARCH_WHERE}`,
      [q],
    );
    const total = totalResult.rows[0]?.count ?? 0;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, pageCount);

    const result = await db.query<{
      id: string;
      name: string;
      birth_date: string;
      status: string;
      age_group: string;
      therapist_name: string | null;
      guardian_names: string;
      guardian_count: number;
    }>(
      `SELECT
         c.id, c.name, to_char(c.birth_date, 'YYYY-MM-DD') AS birth_date, c.status, c.age_group,
         app.therapist_name_for_client(c.id) AS therapist_name,
         COALESCE(g.names, '') AS guardian_names,
         COALESCE(g.count, 0)::int AS guardian_count
       FROM clients c
       LEFT JOIN LATERAL (
         SELECT
           string_agg(DISTINCT gu.name, ', ' ORDER BY gu.name) AS names,
           count(DISTINCT cg.guardian_id) AS count
         FROM client_guardians cg
         JOIN guardians gu ON gu.id = cg.guardian_id AND gu.tenant_id = cg.tenant_id
         WHERE cg.client_id = c.id AND cg.tenant_id = c.tenant_id
       ) g ON true
       WHERE ${CLIENT_SEARCH_WHERE}
       ORDER BY c.name
       LIMIT $2 OFFSET $3`,
      [q, pageSize, (safePage - 1) * pageSize],
    );

    return {
      items: result.rows.map(
        (row): ClientSummary => ({
          id: row.id,
          name: row.name,
          birthDate: row.birth_date,
          status: row.status,
          ageGroup: row.age_group,
          therapistName: row.therapist_name,
          guardianNames: row.guardian_names,
          guardianCount: row.guardian_count,
        }),
      ),
      total,
      page: safePage,
      pageSize,
    };
  });
}

export type ClientDetail = {
  id: string;
  name: string;
  birthDate: string;
  gender: string | null;
  status: string;
  ageGroup: string;
  primaryStaffId: string | null;
  referralSource: string | null;
  memo: string | null;
  therapistName: string | null;
  guardians: {
    id: string;
    name: string;
    relation: string;
    phone: string | null;
    email: string | null;
    role: string;
    isLegalRep: boolean;
    isPayer: boolean;
    isNotifier: boolean;
    isSigner: boolean;
    canViewReport: boolean;
  }[];
  appointments: Appointment[];
  notes: {
    id: string;
    appointmentId: string;
    status: NoteStatus;
    version: number;
    updatedAt: Date;
    preview: string;
    startAt: Date;
  }[];
};

export async function getClientDetail(session: Session, clientId: string): Promise<ClientDetail | null> {
  return withSession(session, async (db) => {
    const client = await db.query<{
      id: string;
      name: string;
      birth_date: string;
      gender: string | null;
      status: string;
      age_group: string;
      primary_staff_id: string | null;
      referral_source: string | null;
      memo: string | null;
      therapist_name: string | null;
    }>(
      `SELECT c.id, c.name, to_char(c.birth_date, 'YYYY-MM-DD') AS birth_date,
              c.gender, c.status, c.age_group, c.primary_staff_id,
              c.referral_source, c.memo,
              app.therapist_name_for_client(c.id) AS therapist_name
       FROM clients c
       WHERE c.id = $1`,
      [clientId],
    );
    const row = client.rows[0];
    if (!row) return null;

    const guardians = await db.query<{
      id: string;
      name: string;
      relation: string;
      phone: string | null;
      email: string | null;
      role: string;
      is_legal_rep: boolean;
      is_payer: boolean;
      is_notifier: boolean;
      is_signer: boolean;
      can_view_report: boolean;
    }>(
      `SELECT g.id, g.name, g.relation, g.phone, g.email, cg.role, cg.is_legal_rep, cg.is_payer,
              cg.is_notifier, cg.is_signer, cg.can_view_report
       FROM client_guardians cg
       JOIN guardians g ON g.id = cg.guardian_id AND g.tenant_id = cg.tenant_id
       WHERE cg.client_id = $1
       ORDER BY cg.is_payer DESC, g.name`,
      [clientId],
    );

    const appointments = await db.query<RawAppointment>(
      `${APPOINTMENT_SELECT}
       WHERE a.client_id = $1
       ORDER BY a.start_at DESC
       LIMIT 20`,
      [clientId],
    );

    const notes = await db.query<{
      id: string;
      appointment_id: string;
      status: NoteStatus;
      version: number;
      updated_at: Date;
      preview: string;
      start_at: Date;
    }>(
      `SELECT n.id, n.appointment_id, n.status, n.version, n.updated_at,
              left(concat_ws(' ', n.content->>'goal', n.content->>'activity'), 180) AS preview, a.start_at
       FROM session_notes n
       JOIN appointments a ON a.id = n.appointment_id AND a.tenant_id = n.tenant_id
       WHERE a.client_id = $1
       ORDER BY a.start_at DESC
       LIMIT 20`,
      [clientId],
    );

    return {
      id: row.id,
      name: row.name,
      birthDate: row.birth_date,
      gender: row.gender,
      status: row.status,
      ageGroup: row.age_group,
      primaryStaffId: row.primary_staff_id,
      referralSource: row.referral_source,
      memo: row.memo,
      therapistName: row.therapist_name,
      guardians: guardians.rows.map((g) => ({
        id: g.id,
        name: g.name,
        relation: g.relation,
        phone: g.phone,
        email: g.email,
        role: g.role,
        isLegalRep: g.is_legal_rep,
        isPayer: g.is_payer,
        isNotifier: g.is_notifier,
        isSigner: g.is_signer,
        canViewReport: g.can_view_report,
      })),
      appointments: appointments.rows.map(mapAppointment),
      notes: notes.rows.map((n) => ({
        id: n.id,
        appointmentId: n.appointment_id,
        status: n.status,
        version: n.version,
        updatedAt: n.updated_at,
        preview: n.preview,
        startAt: n.start_at,
      })),
    };
  });
}

export type NoteDetail = {
  appointment: Appointment;
  note: {
    id: string;
    content: NoteContent;
    status: NoteStatus;
    version: number;
    approvedAt: Date | null;
    updatedAt: Date;
  } | null;
  history: {
    version: number;
    content: NoteContent;
    status: NoteStatus;
    createdAt: Date;
  }[];
  signatures: SessionSignaturePair;
};

type RawSessionSigRow = {
  id: string;
  appointment_id: string;
  session_note_id: string | null;
  client_id: string;
  signer_kind: SessionSignerKind;
  signer_role: string;
  signer_name: string;
  method: SessionSignatureMethod;
  signature_data_url: string;
  signature_sha256: string;
  content_sha256: string;
  doc_version: string;
  version: number;
  signed_at: string | Date;
  ip: string | null;
  user_agent: string | null;
  supersedes_id: string | null;
};

function mapSessionSigRow(row: RawSessionSigRow): SessionSignatureRow {
  return {
    id: row.id,
    appointmentId: row.appointment_id,
    sessionNoteId: row.session_note_id,
    clientId: row.client_id,
    signerKind: row.signer_kind,
    signerRole: row.signer_role,
    signerName: row.signer_name,
    method: row.method,
    signatureDataUrl: row.signature_data_url,
    signatureSha256: row.signature_sha256,
    contentSha256: row.content_sha256,
    docVersion: row.doc_version,
    version: row.version,
    signedAt: new Date(row.signed_at).toISOString(),
    ip: row.ip,
    userAgent: row.user_agent,
    supersedesId: row.supersedes_id,
  };
}

export async function getNoteDetail(session: Session, appointmentId: string): Promise<NoteDetail | null> {
  return withSession(session, async (db) => {
    const appointment = await db.query<RawAppointment>(
      `${APPOINTMENT_SELECT} WHERE a.id = $1`,
      [appointmentId],
    );
    const appointmentRow = appointment.rows[0];
    if (!appointmentRow) return null;

    const note = await db.query<{
      id: string;
      content: unknown;
      status: NoteStatus;
      version: number;
      approved_at: Date | null;
      updated_at: Date;
    }>(
      `SELECT id, content, status, version, approved_at, updated_at
       FROM session_notes WHERE appointment_id = $1`,
      [appointmentId],
    );
    const noteRow = note.rows[0];

    const [history, sigRes] = await Promise.all([
      noteRow
        ? db.query<{
            version: number;
            content: unknown;
            status: NoteStatus;
            created_at: Date;
          }>(
            `SELECT version, content, status, created_at
             FROM session_note_revisions
             WHERE session_note_id = $1
             ORDER BY version DESC`,
            [noteRow.id],
          )
        : Promise.resolve({ rows: [] }),
      db.query<RawSessionSigRow>(
        `SELECT DISTINCT ON (signer_kind)
           id, appointment_id, session_note_id, client_id, signer_kind, signer_role,
           signer_name, method, signature_data_url, signature_sha256, content_sha256,
           doc_version, version, signed_at, host(ip) AS ip, user_agent, supersedes_id
         FROM session_signatures
         WHERE tenant_id = $1 AND appointment_id = $2
         ORDER BY signer_kind, version DESC, signed_at DESC`,
        [session.tenantId, appointmentId],
      ),
    ]);

    const signatures: SessionSignaturePair = { guardian: null, provider: null };
    for (const row of sigRes.rows) {
      if (row.signer_kind === "guardian") signatures.guardian = mapSessionSigRow(row);
      if (row.signer_kind === "provider") signatures.provider = mapSessionSigRow(row);
    }

    const mappedAppointment = mapAppointment(appointmentRow);
    if (session.role === "guardian") {
      mappedAppointment.therapistBirthDate = null;
    }

    return {
      appointment: mappedAppointment,
      note: noteRow
        ? {
            id: noteRow.id,
            content: normalizeNoteContent(noteRow.content),
            status: noteRow.status,
            version: noteRow.version,
            approvedAt: noteRow.approved_at,
            updatedAt: noteRow.updated_at,
          }
        : null,
      history: history.rows.map((h) => ({
        version: h.version,
        content: normalizeNoteContent(h.content),
        status: h.status,
        createdAt: h.created_at,
      })),
      signatures,
    };
  });
}

export type OrgDisplayInfo = {
  orgName: string;
  representativeName: string;
  providerRegNo: string;
  address: string;
  designatedMunicipality: string;
  templateCode: AuditTemplateCode;
  template: AuditMunicipalityTemplate;
  requiresDualSignature: boolean;
};

export async function getOrgDisplayInfo(session: Session): Promise<OrgDisplayInfo> {
  return withSession(session, async (db) => {
    const tenantRes = await db.query<{ name: string }>(
      `SELECT name FROM tenants WHERE id = $1 LIMIT 1`,
      [session.tenantId],
    );
    const tenantName = tenantRes.rows[0]?.name?.trim() || "제공기관";

    if (session.role === "guardian") {
      const template = getAuditTemplate(DEFAULT_AUDIT_TEMPLATE_CODE);
      return {
        orgName: tenantName,
        representativeName: "",
        providerRegNo: "",
        address: "",
        designatedMunicipality: template.municipalityLabel,
        templateCode: template.code,
        template,
        requiresDualSignature: template.requiresDualSignaturePerSession,
      };
    }

    const orgRes = await db.query<{
      org_name: string | null;
      representative_name: string | null;
      provider_reg_no: string | null;
      address: string | null;
      designated_municipality: string | null;
      checklist_template_code: string | null;
    }>(
      `SELECT org_name, representative_name, provider_reg_no, address,
              designated_municipality, checklist_template_code
       FROM org_profile
       WHERE tenant_id = $1
       LIMIT 1`,
      [session.tenantId],
    );
    const row = orgRes.rows[0];
    const templateCode = isAuditTemplateCode(row?.checklist_template_code)
      ? row.checklist_template_code
      : DEFAULT_AUDIT_TEMPLATE_CODE;
    const template = getAuditTemplate(templateCode);

    return {
      orgName: row?.org_name?.trim() || tenantName,
      representativeName: row?.representative_name?.trim() || "",
      providerRegNo: row?.provider_reg_no?.trim() || "",
      address: row?.address?.trim() || "",
      designatedMunicipality: row?.designated_municipality?.trim() || template.municipalityLabel,
      templateCode,
      template,
      requiresDualSignature: template.requiresDualSignaturePerSession,
    };
  });
}

export type MonthlyForm11Session = {
  appointmentId: string;
  startAt: Date;
  endAt: Date;
  durationMinutes: number;
  status: AppointmentStatus;
  room: string | null;
  therapistName: string;
  therapistBirthDate: string | null;
  serviceCode: string | null;
  serviceName: string | null;
  note: {
    id: string;
    content: NoteContent;
    status: NoteStatus;
    version: number;
    approvedAt: Date | null;
  } | null;
  signatures: SessionSignaturePair;
};

export type MonthlyForm11Data = {
  client: {
    id: string;
    name: string;
    birthDate: string;
    primaryTherapistName: string | null;
    primaryTherapistBirthDate: string | null;
  };
  month: string;
  org: OrgDisplayInfo;
  sessions: MonthlyForm11Session[];
  summary: MonthlyForm11Summary;
  serviceNames: string[];
  providers: { name: string; birthDate: string | null }[];
};

export async function getMonthlyForm11Data(
  session: Session,
  input: { clientId: string; month: string; includeScheduled?: boolean },
): Promise<MonthlyForm11Data | null> {
  const bounds = buildMonthlyRangeUtcBounds(input.month);
  if (!bounds) return null;

  const org = await getOrgDisplayInfo(session);

  return withSession(session, async (db) => {
    const clientRes = await db.query<{
      id: string;
      name: string;
      birth_date: string;
      primary_therapist_name: string | null;
      primary_therapist_birth_date: string | null;
    }>(
      `SELECT c.id, c.name, to_char(c.birth_date, 'YYYY-MM-DD') AS birth_date,
              app.therapist_name_for_client(c.id) AS primary_therapist_name,
              to_char(stf.birth_date, 'YYYY-MM-DD') AS primary_therapist_birth_date
       FROM clients c
       LEFT JOIN staff stf ON stf.id = c.primary_staff_id AND stf.tenant_id = c.tenant_id
       WHERE c.id = $1`,
      [input.clientId],
    );
    const clientRow = clientRes.rows[0];
    if (!clientRow) return null;

    const statusFilter = input.includeScheduled
      ? "a.status IN ('done', 'scheduled')"
      : "a.status = 'done'";

    const apptRes = await db.query<
      RawAppointment & {
        note_content: unknown;
        note_version: number | null;
        note_approved_at: Date | null;
      }
    >(
      `SELECT
         a.id, a.start_at, a.end_at, a.status, a.room, a.kind, a.staff_id, a.series_id,
         a.recurrence_rule, a.makeup_for_id,
         c.id AS client_id, c.name AS client_name,
         to_char(c.birth_date, 'YYYY-MM-DD') AS client_birth_date,
         app.therapist_name_for_appointment(a.id) AS therapist_name,
         to_char(stf.birth_date, 'YYYY-MM-DD') AS therapist_birth_date,
         st.code AS service_code,
         st.name AS service_name,
         n.id AS note_id, n.status AS note_status,
         n.content AS note_content, n.version AS note_version, n.approved_at AS note_approved_at
       FROM appointments a
       JOIN clients c ON c.id = a.client_id AND c.tenant_id = a.tenant_id
       LEFT JOIN staff stf ON stf.id = a.staff_id AND stf.tenant_id = a.tenant_id
       LEFT JOIN client_service_registrations csr
         ON csr.id = a.service_registration_id AND csr.tenant_id = a.tenant_id
       LEFT JOIN service_types st ON st.id = csr.service_type_id AND st.tenant_id = a.tenant_id
       LEFT JOIN session_notes n ON n.appointment_id = a.id AND n.tenant_id = a.tenant_id
       WHERE a.client_id = $1
         AND ${statusFilter}
         AND a.start_at >= $2::timestamptz
         AND a.start_at < $3::timestamptz
       ORDER BY a.start_at ASC`,
      [input.clientId, bounds.startIso, bounds.endIso],
    );

    const appointmentIds = apptRes.rows.map((r) => r.id);
    const sigByAppointment = new Map<string, SessionSignaturePair>();

    if (appointmentIds.length > 0) {
      const sigRes = await db.query<RawSessionSigRow>(
        `SELECT DISTINCT ON (appointment_id, signer_kind)
           id, appointment_id, session_note_id, client_id, signer_kind, signer_role,
           signer_name, method, signature_data_url, signature_sha256, content_sha256,
           doc_version, version, signed_at, host(ip) AS ip, user_agent, supersedes_id
         FROM session_signatures
         WHERE tenant_id = $1 AND appointment_id = ANY($2::uuid[])
         ORDER BY appointment_id, signer_kind, version DESC, signed_at DESC`,
        [session.tenantId, appointmentIds],
      );
      for (const row of sigRes.rows) {
        const pair = sigByAppointment.get(row.appointment_id) ?? { guardian: null, provider: null };
        if (row.signer_kind === "guardian") pair.guardian = mapSessionSigRow(row);
        if (row.signer_kind === "provider") pair.provider = mapSessionSigRow(row);
        sigByAppointment.set(row.appointment_id, pair);
      }
    }

    const hideStaffBirthDate = session.role === "guardian";
    const sessions: MonthlyForm11Session[] = apptRes.rows.map((row) => ({
      appointmentId: row.id,
      startAt: row.start_at,
      endAt: row.end_at,
      durationMinutes: calcDurationMinutes(row.start_at, row.end_at),
      status: row.status,
      room: row.room,
      therapistName: row.therapist_name,
      therapistBirthDate: hideStaffBirthDate ? null : (row.therapist_birth_date ?? null),
      serviceCode: row.service_code ?? null,
      serviceName: row.service_name ?? null,
      note: row.note_id
        ? {
            id: row.note_id,
            content: normalizeNoteContent(row.note_content),
            status: row.note_status as NoteStatus,
            version: row.note_version ?? 1,
            approvedAt: row.note_approved_at ?? null,
          }
        : null,
      signatures: sigByAppointment.get(row.id) ?? { guardian: null, provider: null },
    }));

    const summary = summarizeMonthlySessions(sessions);
    const serviceNames = Array.from(
      new Set(sessions.map((s) => s.serviceName).filter((n): n is string => Boolean(n))),
    );
    const providerMap = new Map<string, string | null>();
    for (const s of sessions) {
      if (!providerMap.has(s.therapistName)) {
        providerMap.set(s.therapistName, s.therapistBirthDate);
      }
    }
    const providers = Array.from(providerMap.entries()).map(([name, birthDate]) => ({
      name,
      birthDate,
    }));

    return {
      client: {
        id: clientRow.id,
        name: clientRow.name,
        birthDate: clientRow.birth_date,
        primaryTherapistName: clientRow.primary_therapist_name,
        primaryTherapistBirthDate: hideStaffBirthDate
          ? null
          : (clientRow.primary_therapist_birth_date ?? null),
      },
      month: input.month,
      org,
      sessions,
      summary,
      serviceNames,
      providers,
    };
  });
}

export async function getAppointmentsBetween(session: Session, startAt: string, endAt: string) {
  return withSession(session, async (db) => {
    const result = await db.query<RawAppointment>(
      `${APPOINTMENT_SELECT}
       WHERE a.start_at >= $1::timestamptz AND a.start_at < $2::timestamptz
       ORDER BY a.start_at`,
      [startAt, endAt],
    );
    return result.rows.map(mapAppointment);
  });
}

export async function getAppointmentById(session: Session, appointmentId: string) {
  return withSession(session, async (db) => {
    const result = await db.query<RawAppointment>(
      `${APPOINTMENT_SELECT} WHERE a.id = $1`,
      [appointmentId],
    );
    return result.rows[0] ? mapAppointment(result.rows[0]) : null;
  });
}

export async function getSeriesScopeCounts(session: Session, appointmentId: string) {
  return withSession(session, async (db) => {
    const result = await db.query<{ changing: number; kept: number }>(
      `SELECT count(*) FILTER (WHERE s.status = 'scheduled')::int AS changing,
              count(*) FILTER (WHERE s.status <> 'scheduled')::int AS kept
       FROM appointments a
       JOIN appointments s ON s.series_id = a.series_id AND s.tenant_id = a.tenant_id
         AND s.start_at >= a.start_at
       WHERE a.id = $1 AND a.series_id IS NOT NULL`,
      [appointmentId],
    );
    return result.rows[0] ?? { changing: 0, kept: 0 };
  });
}

export type VoiceDraft = {
  id: string;
  transcript: string;
  model: "browser" | "manual";
  hasAudio: boolean;
  createdAt: string;
};

export async function listVoiceDrafts(session: Session, appointmentId: string): Promise<VoiceDraft[]> {
  return withSession(session, async (db) => {
    const result = await db.query<{
      id: string;
      transcript: string;
      model: VoiceDraft["model"];
      has_audio: boolean;
      created_at: Date;
    }>(
      `SELECT id, transcript, model, audio_asset_id IS NOT NULL AS has_audio, created_at
       FROM ai_drafts WHERE appointment_id = $1 AND model <> 'mock' -- old dummy sentences
       ORDER BY created_at DESC LIMIT 5`,
      [appointmentId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      transcript: row.transcript,
      model: row.model,
      hasAudio: row.has_audio,
      createdAt: row.created_at.toISOString(),
    }));
  });
}

export type AudioAsset = { id: string; source: "recording" | "upload"; durationSec: number | null; createdAt: Date; expiresAt: Date };

export async function listAudioAssets(session: Session, appointmentId: string): Promise<AudioAsset[]> {
  return withSession(session, async (db) => {
    const result = await db.query(
      `SELECT id, source, duration_sec, created_at, expires_at FROM audio_assets
       WHERE appointment_id = $1 AND purged_at IS NULL ORDER BY created_at DESC`,
      [appointmentId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      source: row.source,
      durationSec: row.duration_sec,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    }));
  });
}

export type ClientOption = {
  id: string;
  name: string;
};

export async function listClientOptions(session: Session): Promise<ClientOption[]> {
  return withSession(session, async (db) => {
    const result = await db.query<{ id: string; name: string }>(
      `SELECT c.id, c.name
       FROM clients c
       WHERE c.status <> 'closed'
       ORDER BY c.name
       LIMIT 300`,
    );
    return result.rows.map((row) => ({
      id: row.id,
      name: row.name,
    }));
  });
}

export async function listRoomOptions(session: Session): Promise<string[]> {
  return withSession(session, async (db) => {
    const result = await db.query<{ room: string }>(
      `SELECT DISTINCT room FROM appointments
       WHERE room IS NOT NULL AND room <> ''
       ORDER BY room`,
    );
    return result.rows.map((row) => row.room);
  });
}

export async function countActiveClients(session: Session) {
  return withSession(session, async (db) => {
    const result = await db.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM clients WHERE status = 'active'",
    );
    return result.rows[0]?.count ?? 0;
  });
}

export type StaffOption = { id: string; name: string };

export async function listStaff(session: Session): Promise<StaffOption[]> {
  return withSession(session, async (db) => {
    const result = await db.query<{ id: string; name: string }>(
      `SELECT s.id, u.name
       FROM staff s
       JOIN users u ON u.id = s.user_id AND u.tenant_id = s.tenant_id
       ORDER BY u.name`,
    );
    return result.rows;
  });
}

export type GuardianOption = {
  id: string;
  name: string;
  relation: string;
  phone: string | null;
  email: string | null;
};

export async function listGuardians(session: Session): Promise<GuardianOption[]> {
  return withSession(session, async (db) => {
    const result = await db.query<GuardianOption>(
      "SELECT id, name, relation, phone, email FROM guardians ORDER BY name",
    );
    return result.rows;
  });
}

export async function getGuardian(session: Session, guardianId: string): Promise<GuardianOption | null> {
  return withSession(session, async (db) => {
    const result = await db.query<GuardianOption>(
      "SELECT id, name, relation, phone, email FROM guardians WHERE id = $1",
      [guardianId],
    );
    return result.rows[0] ?? null;
  });
}

// M3 Slice 1 (AI-05): approved notes' goal_scores on the appointment time axis.
export async function getClientGoalProgress(
  session: Session,
  clientId: string,
): Promise<GoalScoreEntry[]> {
  return withSession(session, async (db) => {
    const result = await db.query<{
      date: string;
      goal_scores: unknown;
    }>(
      `SELECT to_char(a.start_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS date, n.goal_scores
       FROM session_notes n
       JOIN appointments a ON a.id = n.appointment_id AND a.tenant_id = n.tenant_id
       WHERE a.client_id = $1 AND n.status = 'approved'
       ORDER BY a.start_at ASC`,
      [clientId],
    );
    return result.rows.map((row) => {
      const raw = row.goal_scores;
      const scores: Record<string, number> = {};
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
          if (typeof value === "number") scores[key] = value;
        }
      }
      return { date: row.date, scores };
    });
  });
}

// M3 Slice 1 (AI-10): scheduled sessions in the coming week for the usage rate.
export async function countScheduledUpcoming(session: Session, days = 7) {
  return withSession(session, async (db) => {
    const result = await db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM appointments
       WHERE status = 'scheduled'
         AND start_at >= now()
         AND start_at < now() + ($1 || ' days')::interval`,
      [String(Math.min(Math.max(days, 1), 31))],
    );
    return result.rows[0]?.count ?? 0;
  });
}
