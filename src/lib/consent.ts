import type { Session } from "./auth";
import { withSession } from "./db";
import { ageFromBirthDate } from "./format";

// PRD CO-01 "필수·선택 구분". 구분 값은 센터·법률 확인 전 초안이다.
export const CONSENT_TYPES = [
  { type: "privacy", label: "개인정보 수집·이용", requirement: "필수", title: "개인정보를 어떻게 쓰는지 확인해 주세요" },
  { type: "sensitive", label: "상담·치료 기록 등 민감정보", requirement: "필수", title: "상담·치료 기록은 민감정보입니다" },
  { type: "voucher", label: "바우처 안내", requirement: "안내 확인", title: "바우처 이용 안내를 확인해 주세요" },
  { type: "legal_rep", label: "만 14세 미만 법정대리인 확인", requirement: "필수", title: "법정대리인 자격을 확인해 주세요" },
] as const;

export type ConsentType = (typeof CONSENT_TYPES)[number]["type"];
export const DRAFT_NOTICE = "초안 · 확정 전";
export const DRAFT_BANNER =
  "법률 검토 전 예시 문구입니다. 센터와 법률 확인을 거치기 전에는 실제 효력이 없습니다.";

export function isConsentType(value: string): value is ConsentType {
  return CONSENT_TYPES.some((item) => item.type === value);
}

export function consentTypeLabel(type: ConsentType) {
  return CONSENT_TYPES.find((item) => item.type === type)?.label ?? type;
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

export function recordStatus(record: ConsentRecord, records: ConsentRecord[], documents: ConsentDocument[]) {
  if (record.action === "revoke") return { label: "철회 기록", variant: "danger" as const };
  if (records.some((other) => other.action === "revoke" && other.supersedesId === record.id)) {
    return { label: "철회됨", variant: "danger" as const };
  }
  if (latestRecord(records, record.type)?.id !== record.id) {
    return { label: "이전 서명", variant: "neutral" as const };
  }
  return documents.some((document) => document.id === record.documentId)
    ? { label: "유효", variant: "success" as const }
    : { label: "재동의 필요", variant: "warning" as const };
}

export function signMethodText(record: ConsentRecord) {
  const act = record.action === "revoke" ? "철회" : "서명";
  const method =
    record.method === "in_person"
      ? `센터 대면 ${act} · 진행 직원 ${record.conductedByName}`
      : `보호자 로그인 ${act}`;
  return record.signerIsLegalRep ? `법정대리인 · ${method}` : method;
}
