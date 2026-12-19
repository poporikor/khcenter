import type { Session } from "@/lib/auth";
import { withSession } from "@/lib/db";
import {
  buildSessionContentHash,
  normalizeSignerName,
  validateSignaturePngDataUrl,
  type SignaturePngError,
} from "@/lib/signature";

export type SessionSignerKind = "guardian" | "provider";
export type SessionSignatureMethod = "guardian_login" | "in_person" | "provider_login";

export type SessionSignatureRow = {
  id: string;
  appointmentId: string;
  sessionNoteId: string | null;
  clientId: string;
  signerKind: SessionSignerKind;
  signerRole: string;
  signerName: string;
  method: SessionSignatureMethod;
  signatureDataUrl: string;
  signatureSha256: string;
  contentSha256: string;
  docVersion: string;
  version: number;
  signedAt: string;
  ip: string | null;
  userAgent: string | null;
  supersedesId: string | null;
};

export type SessionSignaturePair = {
  guardian: SessionSignatureRow | null;
  provider: SessionSignatureRow | null;
};

type RawSignatureRow = {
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

function mapRow(row: RawSignatureRow): SessionSignatureRow {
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

export async function getSessionSignatures(
  session: Session,
  appointmentId: string,
): Promise<SessionSignaturePair> {
  return withSession(session, async (db) => {
    const res = await db.query<RawSignatureRow>(
      `SELECT DISTINCT ON (signer_kind)
         id, appointment_id, session_note_id, client_id, signer_kind, signer_role,
         signer_name, method, signature_data_url, signature_sha256, content_sha256,
         doc_version, version, signed_at, host(ip) AS ip, user_agent, supersedes_id
       FROM session_signatures
       WHERE tenant_id = $1 AND appointment_id = $2
       ORDER BY signer_kind, version DESC, signed_at DESC`,
      [session.tenantId, appointmentId],
    );
    const pair: SessionSignaturePair = { guardian: null, provider: null };
    for (const row of res.rows) {
      if (row.signer_kind === "guardian") pair.guardian = mapRow(row);
      if (row.signer_kind === "provider") pair.provider = mapRow(row);
    }
    return pair;
  });
}

export type SignSessionError =
  | "permission"
  | "not_found"
  | "invalid_name"
  | "already_signed"
  | "save_failed"
  | SignaturePngError;

export async function signSessionAppointment(
  session: Session,
  input: {
    appointmentId: string;
    signerKind: SessionSignerKind;
    signerName: string;
    signatureDataUrl: string;
    docVersion?: string;
    ip?: string | null;
    userAgent?: string | null;
    supersedesId?: string | null;
    guardianId?: string | null;
  },
): Promise<{ ok: true; signature: SessionSignatureRow } | { ok: false; error: SignSessionError }> {
  const signerName = normalizeSignerName(input.signerName);
  if (!signerName) return { ok: false, error: "invalid_name" };

  const validated = validateSignaturePngDataUrl(input.signatureDataUrl);
  if (!validated.ok) return { ok: false, error: validated.error };

  const isGuardian = session.role === "guardian";
  let method: SessionSignatureMethod;
  if (input.signerKind === "provider") {
    if (isGuardian) return { ok: false, error: "permission" };
    method = "provider_login";
  } else {
    method = isGuardian ? "guardian_login" : "in_person";
  }

  const docVersion = input.docVersion?.trim() || "11ho-session-v1";

  return withSession(session, async (db) => {
    const apptRes = await db.query<{
      id: string;
      client_id: string;
      start_at: Date;
      end_at: Date;
      service_label: string | null;
      note_id: string | null;
      note_version: number | null;
    }>(
      `SELECT
         a.id,
         a.client_id,
         a.start_at,
         a.end_at,
         st.name AS service_label,
         sn.id AS note_id,
         sn.version AS note_version
       FROM appointments a
       LEFT JOIN client_service_registrations csr
         ON csr.id = a.service_registration_id AND csr.tenant_id = a.tenant_id
       LEFT JOIN service_types st
         ON st.id = csr.service_type_id AND st.tenant_id = a.tenant_id
       LEFT JOIN session_notes sn
         ON sn.appointment_id = a.id AND sn.tenant_id = a.tenant_id
       WHERE a.id = $1 AND a.tenant_id = $2`,
      [input.appointmentId, session.tenantId],
    );
    const appt = apptRes.rows[0];
    if (!appt) return { ok: false, error: "not_found" };

    const contentSha256 = buildSessionContentHash({
      appointmentId: appt.id,
      clientId: appt.client_id,
      startAt: appt.start_at,
      endAt: appt.end_at,
      serviceLabel: appt.service_label,
      sessionNoteId: appt.note_id,
      noteVersion: appt.note_version,
      docVersion,
    });

    try {
      const inserted = await db.query<RawSignatureRow>(
        `INSERT INTO session_signatures (
           tenant_id, appointment_id, session_note_id, client_id,
           signer_kind, signer_user_id, signer_role, signer_name,
           guardian_id, method, signature_data_url, signature_sha256,
           content_sha256, doc_version, ip, user_agent, supersedes_id
         )
         VALUES (
           $1, $2, $3, $4,
           $5, $6, $7, $8,
           $9, $10, $11, $12,
           $13, $14, $15::inet, $16, $17
         )
         RETURNING
           id, appointment_id, session_note_id, client_id, signer_kind, signer_role,
           signer_name, method, signature_data_url, signature_sha256, content_sha256,
           doc_version, version, signed_at, host(ip) AS ip, user_agent, supersedes_id`,
        [
          session.tenantId,
          appt.id,
          appt.note_id,
          appt.client_id,
          input.signerKind,
          session.userId,
          session.role,
          signerName,
          input.guardianId ?? null,
          method,
          validated.dataUrl,
          validated.sha256,
          contentSha256,
          docVersion,
          input.ip ?? null,
          input.userAgent ?? null,
          input.supersedesId ?? null,
        ],
      );
      return { ok: true, signature: mapRow(inserted.rows[0]) };
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "23505") return { ok: false, error: "already_signed" };
      if (code === "42501") return { ok: false, error: "permission" };
      return { ok: false, error: "save_failed" };
    }
  });
}
