"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager } from "@/lib/auth";
import { withSession } from "@/lib/db";
import type { Messages } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import {
  assertBadgeKey,
  parseGrades,
  parseRecordItems,
  SERVICE_CATEGORIES,
  validateProfileInput,
  type GradeInput,
} from "@/lib/service-profile-rules";
import { isUuid, todayIso, type FormState } from "@/lib/validation";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

function localizedErrors(errors: Record<string, string>, dictionary: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(errors).map(([field, key]) => [field, dictionary[key] ?? key]),
  );
}

const isDateOnly = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

function profileErrorMessage(m: Messages, error: unknown) {
  const code = (error as { code?: string }).code;
  if (code === "23505") return m.actions.profileDuplicateDate;
  if (code === "23514") return m.actions.profileInvalidValues;
  if (code === "42501") return m.actions.permission;
  return m.actions.profileSaveFailed;
}

function gradeRows(formData: FormData): GradeInput[] {
  const codes = formData.getAll("grade_code").map(String);
  const labels = formData.getAll("grade_label").map(String);
  const incomes = formData.getAll("grade_income").map(String);
  const governments = formData.getAll("grade_government").map(String);
  const selfPays = formData.getAll("grade_self").map(String);
  return labels.map((label, index) => ({
    code: codes[index] ?? "",
    label,
    incomeBasis: incomes[index] ?? "",
    governmentSupport: governments[index] ?? "",
    selfPay: selfPays[index] ?? "",
  }));
}

export async function saveServiceProfile(
  serviceTypeId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  const { messages: m } = await getRequestMessages();
  const profileErrors = m.validation.profile as Record<string, string>;
  if (!isUuid(serviceTypeId)) return { errors: { form: m.actions.serviceNotFound } };

  const input = {
    unitPrice: text(formData, "unit_price"),
    effectiveFrom: text(formData, "effective_from") || todayIso(),
    monthlySessionLimit: text(formData, "monthly_session_limit"),
    termSessionLimit: text(formData, "term_session_limit"),
    billingCycle: text(formData, "billing_cycle"),
    formSet: text(formData, "form_set"),
    recordItems: text(formData, "record_items"),
    grades: gradeRows(formData),
  };
  const errors = validateProfileInput(input);
  if (Object.keys(errors).length > 0) return { errors: localizedErrors(errors, profileErrors) };
  if (!isDateOnly(input.effectiveFrom)) {
    return { errors: { effectiveFrom: profileErrors.effectiveFrom } };
  }

  try {
    await withSession(session, async (db) => {
      const type = await db.query("SELECT id FROM service_types WHERE id = $1 AND active", [
        serviceTypeId,
      ]);
      if (!type.rowCount) throw new Error("not found");

      const next = await db.query<{ version: number }>(
        "SELECT coalesce(max(version), 0) + 1 AS version FROM service_profile_versions WHERE service_type_id = $1",
        [serviceTypeId],
      );
      await db.query(
        `INSERT INTO service_profile_versions
           (tenant_id, service_type_id, version, effective_from, unit_price, grade_table,
            monthly_session_limit, term_session_limit, billing_cycle, form_set, record_items, created_by)
         VALUES ($1, $2, $3, $4::date, $5, $6::jsonb, $7, $8, $9, $10, $11, $12)`,
        [
          session.tenantId,
          serviceTypeId,
          next.rows[0].version,
          input.effectiveFrom,
          Number(input.unitPrice),
          JSON.stringify(parseGrades(input.grades)),
          input.monthlySessionLimit ? Number(input.monthlySessionLimit) : null,
          input.termSessionLimit ? Number(input.termSessionLimit) : null,
          input.billingCycle,
          input.formSet.trim(),
          parseRecordItems(input.recordItems),
          session.userId,
        ],
      );
      await db.query("UPDATE service_types SET billing_cycle = $1 WHERE id = $2", [
        input.billingCycle,
        serviceTypeId,
      ]);
    });
  } catch (error) {
    return { errors: { form: profileErrorMessage(m, error) } };
  }

  revalidatePath("/services");
  redirect("/services?saved=profile");
}

export async function createServiceType(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  const { messages: m } = await getRequestMessages();
  const name = text(formData, "name");
  const category = text(formData, "category");
  const badgeKey = text(formData, "badge_key");
  const cloneFrom = text(formData, "clone_from");

  const errors: Record<string, string> = {};
  if (!name) errors.name = m.actions.nameRequired;
  else if (name.length > 60) errors.name = m.actions.nameTooLong;
  if (!SERVICE_CATEGORIES.some((option) => option === category)) {
    errors.category = m.actions.categoryRequired;
  }
  if (!assertBadgeKey(badgeKey)) errors.badgeKey = m.actions.badgeRequired;
  if (cloneFrom && !isUuid(cloneFrom)) errors.cloneFrom = m.actions.cloneInvalid;
  if (Object.keys(errors).length > 0) return { errors };

  try {
    await withSession(session, async (db) => {
      const code = `custom_${randomUUID().slice(0, 8)}`;
      const order = await db.query<{ sort_order: number }>(
        "SELECT coalesce(max(sort_order), 0) + 1 AS sort_order FROM service_types",
      );
      const source = cloneFrom
        ? await db.query<{
            billing_cycle: string;
            unit_price: number;
            grade_table: unknown;
            monthly_session_limit: number | null;
            term_session_limit: number | null;
            form_set: string;
            record_items: string[];
          }>(
            `SELECT billing_cycle, unit_price, grade_table, monthly_session_limit,
                    term_session_limit, form_set, record_items
             FROM service_profile_versions
             WHERE service_type_id = $1
             ORDER BY version DESC LIMIT 1`,
            [cloneFrom],
          )
        : null;

      const billingCycle = source?.rows[0]?.billing_cycle ?? "monthly";
      const created = await db.query<{ id: string }>(
        `INSERT INTO service_types
           (tenant_id, code, name, category, billing_cycle, badge_key, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [session.tenantId, code, name, category, billingCycle, badgeKey, order.rows[0].sort_order],
      );
      const serviceTypeId = created.rows[0].id;

      if (source?.rows[0]) {
        const row = source.rows[0];
        await db.query(
          `INSERT INTO service_profile_versions
             (tenant_id, service_type_id, version, effective_from, unit_price, grade_table,
              monthly_session_limit, term_session_limit, billing_cycle, form_set, record_items, created_by)
           VALUES ($1, $2, 1, $3::date, $4, $5::jsonb, $6, $7, $8, $9, $10, $11)`,
          [
            session.tenantId,
            serviceTypeId,
            todayIso(),
            row.unit_price,
            JSON.stringify(row.grade_table ?? []),
            row.monthly_session_limit,
            row.term_session_limit,
            row.billing_cycle,
            row.form_set,
            row.record_items,
            session.userId,
          ],
        );
      } else {
        await db.query("SELECT app.seed_service_profile_defaults($1)", [session.tenantId]);
      }
    });
  } catch (error) {
    return { errors: { form: profileErrorMessage(m, error) } };
  }

  revalidatePath("/services");
  revalidatePath("/clients");
  redirect("/services?saved=created");
}
