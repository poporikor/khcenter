"use server";

import { revalidatePath } from "next/cache";
import { requireManager } from "@/lib/auth";
import { switchAuditTemplateInTx } from "@/lib/audit-package";
import { getAuditTemplate, isAuditTemplateCode } from "@/lib/audit-templates";
import { withSession } from "@/lib/db";

export type MunicipalitySettingsState = {
  ok?: boolean;
  error?: string;
  savedTemplateCode?: string;
  savedMunicipalityLabel?: string;
  migratedCount?: number;
};

export async function saveAuditTemplateAction(
  _prev: MunicipalitySettingsState,
  formData: FormData,
): Promise<MunicipalitySettingsState> {
  const session = await requireManager();
  const rawCode = String(formData.get("checklist_template_code") ?? "").trim();

  if (!isAuditTemplateCode(rawCode)) {
    return { ok: false, error: "invalid_template" };
  }

  try {
    const result = await withSession(session, (db) =>
      switchAuditTemplateInTx(db, session, rawCode),
    );
    const template = getAuditTemplate(result.nextTemplateCode);

    revalidatePath("/settings");
    revalidatePath("/audit");
    revalidatePath("/");

    return {
      ok: true,
      savedTemplateCode: template.code,
      savedMunicipalityLabel: template.municipalityLabel,
      migratedCount: result.migratedCount,
    };
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "42501") {
      return { ok: false, error: "forbidden" };
    }
    return { ok: false, error: "save_failed" };
  }
}
