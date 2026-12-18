"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager } from "@/lib/auth";
import { isMonthKey } from "@/lib/billing-rules";
import { autoReconcile, createEduExport, ingestMockTransactions } from "@/lib/expansion";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

export async function ingestTxn(formData: FormData): Promise<void> {
  const session = await requireManager();
  const month = text(formData, "month");
  const result = await ingestMockTransactions(session, [
    {
      fintechUseNum: text(formData, "fintech_use_num"),
      accountNumber: text(formData, "account_number"),
      txnDate: text(formData, "txn_date"),
      amount: Number(text(formData, "amount") || 0),
      counterparty: text(formData, "counterparty"),
    },
  ]);
  revalidatePath("/payments/reconcile");
  redirect(`/payments/reconcile?month=${month}&saved=${result.ok ? "txn" : "txn_error"}`);
}

export async function runReconcile(formData: FormData): Promise<void> {
  const session = await requireManager();
  const month = text(formData, "month");
  if (!isMonthKey(month)) redirect("/payments/reconcile");
  await autoReconcile(session, month);
  revalidatePath("/payments/reconcile");
  redirect(`/payments/reconcile?month=${month}&saved=reconciled`);
}

export async function exportEduClaim(formData: FormData): Promise<void> {
  const session = await requireManager();
  const month = text(formData, "month");
  const officeCode = text(formData, "office_code");
  const result = await createEduExport(session, officeCode, month);
  revalidatePath("/payments/reconcile");
  redirect(`/payments/reconcile?month=${month}&saved=${result.ok ? "export" : "export_error"}`);
}
