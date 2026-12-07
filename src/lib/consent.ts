import type { Session } from "./auth";
import { withSession } from "./db";
import { ageFromBirthDate } from "./format";
import { formatMessage, type Messages } from "./i18n";

// PRD CO-01 "필수·선택 구분". 구분 값은 센터·법률 확인 전 초안이다.
// 표시 문구(라벨·필수 여부·제목)는 locale 사전의 consentTypes에 있다.
export const CONSENT_TYPES = [
  { type: "privacy" },
  { type: "sensitive" },
  { type: "voucher" },
  { type: "legal_rep" },
] as const;

export type ConsentType = (typeof CONSENT_TYPES)[number]["type"];

export function isConsentType(value: string): value is ConsentType {
  return CONSENT_TYPES.some((item) => item.type === value);
}

export function consentTypeLabel(type: ConsentType, messages: Messages) {
  return messages.consentTypes[type].label;
}

export type ConsentDocument = {
  id: string;
  type: ConsentType;
  docVersion: string;
  title: string;
  body: string;
};

export type ConsentSigner = { id: string; name: string; isLegalRep: boolean; isSelf: boolean };

export type ConsentRecord = {
  id: string;
  type: ConsentType;
  documentId: string;
  docVersion: string;
  guardianId: string;
  signedName: string;
  signedText: string;
  signerIsLegalRep: boolean;
  method: "guardian_login" | "in_person";
  conductedByName: string | null;
  action: "sign" | "revoke";
  signedAt: Date;
  supersedesId: string | null;
};

export async function getConsentPageData(session: Session, clientId: string) {
  return withSession(session, async (db) => {
    const client = (
      await db.query<{ id: string; name: string; birthDate: string }>(
        `SELECT id, name, to_char(birth_date, 'YYYY-MM-DD') AS "birthDate" FROM clients WHERE id = $1`,
        [clientId],
      )
    ).rows[0];
    if (!client) return null;
    const age = ageFromBirthDate(client.birthDate);

    // 표시용 목록이다. 서명 자격의 최종 판정은 DB 트리거(007)가 한다.
    const signers = (
      await db.query<ConsentSigner>(
        `SELECT g.id, g.name, bool_or(cg.is_legal_rep) AS "isLegalRep",
                coalesce(g.user_id = $2, false) AS "isSelf"
         FROM client_guardians cg
         JOIN guardians g ON g.id = cg.guardian_id AND g.tenant_id = cg.tenant_id
         WHERE cg.client_id = $1 AND cg.is_signer
           AND cg.valid_from <= current_date
           AND (cg.valid_to IS NULL OR cg.valid_to >= current_date)
         GROUP BY g.id, g.name, g.user_id
         ORDER BY g.name`,
        [clientId, session.userId],
      )
    ).rows.filter(
      (signer) => (age >= 14 || signer.isLegalRep) && (session.role !== "guardian" || signer.isSelf),
    );

    const documents = (
      await db.query<ConsentDocument>(
        `SELECT DISTINCT ON (type) id, type, doc_version AS "docVersion", title, body
         FROM consent_documents
         WHERE effective_from <= now()
         ORDER BY type, effective_from DESC, created_at DESC`,
      )
    ).rows;

    const records = (
      await db.query<ConsentRecord>(
        `SELECT id, type, document_id AS "documentId", doc_version AS "docVersion",
                guardian_id AS "guardianId", signed_name AS "signedName", signed_text AS "signedText",
                signer_is_legal_rep AS "signerIsLegalRep", method,
                conducted_by_name AS "conductedByName", action, signed_at AS "signedAt",
                supersedes_id AS "supersedesId"
         FROM consent_records
         WHERE client_id = $1
         ORDER BY signed_at DESC, id DESC`,
        [clientId],
      )
    ).rows;

    return { client: { ...client, age, under14: age < 14 }, signers, documents, records };
  });
}

/** records는 최신순이다. */
export function latestRecord(records: ConsentRecord[], type: ConsentType) {
  return records.find((record) => record.type === type);
}

export function recordStatus(
  record: ConsentRecord,
  records: ConsentRecord[],
  documents: ConsentDocument[],
  messages: Messages,
) {
  const c = messages.consent;
  if (record.action === "revoke") return { label: c.statusRevokeRecord, variant: "danger" as const };
  if (records.some((other) => other.action === "revoke" && other.supersedesId === record.id)) {
    return { label: c.statusRevoked, variant: "danger" as const };
  }
  if (latestRecord(records, record.type)?.id !== record.id) {
    return { label: c.statusPrevious, variant: "neutral" as const };
  }
  return documents.some((document) => document.id === record.documentId)
    ? { label: c.statusValid, variant: "success" as const }
    : { label: c.statusReconsent, variant: "warning" as const };
}

export function signMethodText(record: ConsentRecord, messages: Messages) {
  const c = messages.consent;
  const act = record.action === "revoke" ? c.actionRevoke : c.actionSign;
  const method =
    record.method === "in_person"
      ? formatMessage(c.methodInPerson, { action: act, name: record.conductedByName ?? "" })
      : formatMessage(c.methodGuardianLogin, { action: act });
  return record.signerIsLegalRep ? formatMessage(c.methodLegalRep, { method }) : method;
}
