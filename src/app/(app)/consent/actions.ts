"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getConsentPageData, isConsentType, latestRecord } from "@/lib/consent";
import { withSession } from "@/lib/db";
import { isUuid, type FormState } from "@/lib/validation";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();
const fail = (form: string): FormState => ({ errors: { form } });

// 서명과 철회 모두 새 행을 넣는다. 기존 행은 건드리지 않는다.
export async function signConsent(
  clientId: string,
  type: string,
  intent: "sign" | "revoke",
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (!isUuid(clientId) || !isConsentType(type) || (intent !== "sign" && intent !== "revoke")) {
    return fail("동의 항목을 찾을 수 없습니다.");
  }
  if (session.role === "therapist") return fail("치료사는 동의서를 서명할 수 없습니다.");
  if (formData.get("confirm") !== "on") return fail("확인 항목에 체크해 주세요.");

  try {
    const page = await getConsentPageData(session, clientId);
    if (!page) return fail("아동을 찾을 수 없습니다.");

    const guardianId = text(formData, "guardian_id");
    const signer = page.signers.find((entry) => session.role === "guardian" || entry.id === guardianId);
    if (!signer) {
      return fail(
        page.client.under14
          ? "만 14세 미만은 법정대리인으로 표시된 서명 보호자만 서명할 수 있습니다."
          : "서명 권한이 있는 보호자를 선택해 주세요.",
      );
    }
    const signedName = text(formData, "signed_name");
    if (signedName !== signer.name.trim()) return fail("서명자 성명이 연결된 보호자 이름과 같아야 합니다.");

    const latest = latestRecord(page.records, type);
    const current = page.documents.find((entry) => entry.type === type);
    // 화면에서 읽은 문구(또는 서명)와 저장 대상이 같아야 한다.
    const source =
      intent === "revoke"
        ? latest?.action === "sign" && latest.id === text(formData, "record_id")
          ? { id: latest.documentId, docVersion: latest.docVersion, body: latest.signedText }
          : undefined
        : current?.id === text(formData, "document_id")
          ? current
          : undefined;
    if (!source) return fail("동의 문구나 이력이 바뀌었습니다. 화면을 새로 고쳐 다시 확인해 주세요.");

    const inPerson = session.role !== "guardian";
    await withSession(session, (db) =>
      db.query(
        `INSERT INTO consent_records
           (tenant_id, client_id, guardian_id, type, document_id, doc_version, signed_name,
            signed_text, method, signer_user_id, conducted_by_user_id, action, supersedes_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          session.tenantId,
          clientId,
          signer.id,
          type,
          source.id,
          source.docVersion,
          signedName,
          source.body,
          inPerson ? "in_person" : "guardian_login",
          inPerson ? null : session.userId,
          inPerson ? session.userId : null,
          intent,
          latest?.id ?? null,
        ],
      ),
    );
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "42501") return fail("서명 권한이 없습니다. 보호자 연결과 법정대리인 지정을 확인해 주세요.");
    if (code === "23514") return fail("동의 문구와 서명 내용이 맞지 않습니다. 화면을 새로 고쳐 주세요.");
    return fail("저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }

  revalidatePath(`/consent/${clientId}`, "layout");
  redirect(`/consent/${clientId}/history?saved=${intent}`);
}
