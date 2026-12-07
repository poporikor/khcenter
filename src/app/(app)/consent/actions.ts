"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getConsentPageData, isConsentType, latestRecord } from "@/lib/consent";
import { withSession } from "@/lib/db";
import { getRequestMessages } from "@/lib/i18n/server";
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
  const { messages: m } = await getRequestMessages();
  const forms = m.validation.forms;
  if (!isUuid(clientId) || !isConsentType(type) || (intent !== "sign" && intent !== "revoke")) {
    return fail(forms.consentItemNotFound);
  }
  if (session.role === "therapist") return fail(forms.consentTherapistCannotSign);
  if (formData.get("confirm") !== "on") return fail(forms.consentConfirmRequired);

  try {
    const page = await getConsentPageData(session, clientId);
    if (!page) return fail(m.actions.clientNotFound);

    const guardianId = text(formData, "guardian_id");
    const signer = page.signers.find((entry) => session.role === "guardian" || entry.id === guardianId);
    if (!signer) {
      return fail(page.client.under14 ? forms.consentUnder14 : forms.consentSignerRequired);
    }
    const signedName = text(formData, "signed_name");
    if (signedName !== signer.name.trim()) return fail(forms.consentNameMismatch);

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
    if (!source) return fail(forms.consentDocumentChanged);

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
    if (code === "42501") return fail(forms.consentPermission);
    if (code === "23514") return fail(forms.consentInvalid);
    return fail(forms.consentSaveFailed);
  }

  revalidatePath(`/consent/${clientId}`, "layout");
  redirect(`/consent/${clientId}/history?saved=${intent}`);
}
