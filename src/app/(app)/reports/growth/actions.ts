"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { generateGrowthReportDraft, enqueueGrowthDueNotifications } from "@/lib/growth";
import { isUuid } from "@/lib/validation";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

export async function generateGrowthReportAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/reports/growth");
  const clientId = text(formData, "client_id");
  if (!isUuid(clientId)) redirect("/reports/growth?error=1");
  let reportId: string;
  try {
    reportId = await generateGrowthReportDraft(session, clientId);
  } catch {
    redirect("/reports/growth?error=1");
  }
  revalidatePath("/reports/growth");
  redirect(`/reports/${reportId}`);
}

// D-30 도래 알림 적재 (stub) — outbox에 pending 행만 쌓는다.
export async function enqueueGrowthDueAction(): Promise<void> {
  const session = await requireSession();
  await enqueueGrowthDueNotifications(session);
  revalidatePath("/reports/growth");
}
