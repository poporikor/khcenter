"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { sendGuardianPackage, signGuardianPackage } from "@/lib/guardian-package";
import { generateParentReportDraft, transitionReport, type ReportAction } from "@/lib/reports";
import { parseClientIp, parseUserAgent } from "@/lib/signature";
import { isUuid, type FormState } from "@/lib/validation";

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

export async function generateReportDraftAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (session.role === "guardian") return { errors: { form: "permission" } };
  const clientId = text(formData, "client_id");
  const monthKey = text(formData, "month_key");
  const errors: Record<string, string> = {};
  if (!isUuid(clientId)) errors.client_id = "clientRequired";
  if (!/^\d{4}-\d{2}$/.test(monthKey)) errors.month_key = "monthInvalid";
  if (Object.keys(errors).length > 0) return { errors };

  let reportId: string;
  try {
    reportId = await generateParentReportDraft(session, clientId, monthKey);
  } catch (error) {
    if ((error as { code?: string }).code === "42501") return { errors: { form: "permission" } };
    return { errors: { form: "saveFailed" } };
  }
  revalidatePath("/reports");
  redirect(`/reports/${reportId}`);
}

export async function reportTransitionAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/reports");
  const id = text(formData, "id");
  const action = text(formData, "action") as ReportAction;
  const rejectedReason = text(formData, "rejected_reason");
  if (!isUuid(id)) redirect("/reports");
  await transitionReport(session, id, action, rejectedReason || undefined);
  revalidatePath("/reports");
  revalidatePath(`/reports/${id}`);
  redirect(`/reports/${id}`);
}

export async function sendGuardianPackageAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (session.role === "guardian") return { errors: { form: "permission" } };
  const clientId = text(formData, "client_id");
  const monthKey = text(formData, "month_key");
  const errors: Record<string, string> = {};
  if (!isUuid(clientId)) errors.client_id = "clientRequired";
  if (!/^\d{4}-\d{2}$/.test(monthKey)) errors.month_key = "monthInvalid";
  if (Object.keys(errors).length > 0) return { errors };

  const result = await sendGuardianPackage(session, clientId, monthKey);
  if (!result.ok) {
    if (result.error === "permission") return { errors: { form: "permission" } };
    return { errors: { form: "saveFailed" } };
  }
  revalidatePath("/reports");
  return { errors: {} };
}

export async function signGuardianPackageAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  const returnTo = text(formData, "return_to") === "/guardian" ? "/guardian" : "/reports";
  if (session.role !== "guardian") redirect(`${returnTo}?signError=permission`);
  const clientId = text(formData, "client_id");
  const monthKey = text(formData, "month_key");
  const signerName = text(formData, "signer_name");
  const signatureData = text(formData, "signature_data");
  if (!isUuid(clientId) || !/^\d{4}-\d{2}$/.test(monthKey)) {
    redirect(`${returnTo}?signError=invalid_request`);
  }
  const reqHeaders = await headers();
  const result = await signGuardianPackage(session, clientId, monthKey, {
    signerName: signerName || undefined,
    signatureDataUrl: signatureData || undefined,
    ip: parseClientIp(reqHeaders),
    userAgent: parseUserAgent(reqHeaders),
  });
  if (!result.ok) {
    redirect(`${returnTo}?signError=${encodeURIComponent(result.error)}`);
  }
  revalidatePath("/reports");
  revalidatePath("/guardian");
  redirect(`${returnTo}?signed=1`);
}
