"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { changePlan, confirmSecurityDoc, SECURITY_DOC_TYPES, type SecurityDocType } from "@/lib/saas";
import type { PlanCode } from "@/lib/saas-rules";
import { PLAN_RULES } from "@/lib/saas-rules";

export async function changePlanAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  const planCode = String(formData.get("plan") ?? "");
  if (!(planCode in PLAN_RULES)) redirect("/billing?error=unknown_plan");
  const result = await changePlan(session, planCode as PlanCode);
  revalidatePath("/billing");
  if (!result.ok) redirect(`/billing?error=${result.error}`);
  redirect("/billing?saved=plan");
}

export async function confirmSecurityDocAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  const docType = String(formData.get("docType") ?? "");
  if (!SECURITY_DOC_TYPES.includes(docType as SecurityDocType)) {
    redirect("/billing?error=unknown_doc");
  }
  const result = await confirmSecurityDoc(session, docType as SecurityDocType);
  revalidatePath("/billing");
  if (!result.ok) redirect(`/billing?error=${result.error}`);
  redirect("/billing?saved=doc");
}
