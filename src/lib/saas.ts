// M4 SaaS화 서비스 계층 (PRD v1.8 §8.1 M4 · PL-05).
// 구독 조회·플랜 전환(mock)·셀프 온보딩·보안문서 상태 갱신.
// 외부 유료 PG/빌링키 실결제 호출 금지 — billing_provider는 mock 고정.

import { randomUUID, scryptSync } from "node:crypto";
import pg from "pg";
import type { Db } from "./db";
import { withSession } from "./db";
import type { Session } from "./auth";
import { PLAN_RULES, checkLimit, isFeatureEnabled, canChangePlan, type PlanCode } from "./saas-rules";

export type SecurityDocType =
  | "privacy_policy"
  | "subcontract"
  | "access_control"
  | "retention"
  | "incident_response";

export const SECURITY_DOC_TYPES: SecurityDocType[] = [
  "privacy_policy",
  "subcontract",
  "access_control",
  "retention",
  "incident_response",
];

export type SubscriptionView = {
  planCode: PlanCode;
  status: string;
  billingProvider: string;
  trialEndsAt: string | null;
  limits: { maxChildren: number | null; maxStaff: number | null; aiMinutes: number | null };
  usage: { children: number; staff: number };
  childCheck: ReturnType<typeof checkLimit>;
  staffCheck: ReturnType<typeof checkLimit>;
  features: string[];
  securityDocs: { docType: SecurityDocType; status: string; confirmedAt: string | null }[];
};

type SubscriptionRow = {
  plan_code: PlanCode;
  status: string;
  billing_provider: string;
  trial_ends_at: string | Date | null;
  max_children: number | null;
  max_staff: number | null;
  ai_minutes: number | null;
  features: string[];
};

async function loadSubscription(db: Db, tenantId: string): Promise<SubscriptionRow | null> {
  const { rows } = await db.query<SubscriptionRow>(
    `SELECT ts.plan_code, ts.status, ts.billing_provider, ts.trial_ends_at,
            pl.max_children, pl.max_staff, pl.ai_minutes, pl.features
       FROM tenant_subscriptions ts
       JOIN plan_limits pl ON pl.plan_code = ts.plan_code
      WHERE ts.tenant_id = $1 AND ts.status IN ('trialing', 'active')
      ORDER BY ts.created_at DESC LIMIT 1`,
    [tenantId],
  );
  return rows[0] ?? null;
}

export async function getSubscriptionView(session: Session): Promise<SubscriptionView> {
  return withSession(session, async (db) => {
    const sub = await loadSubscription(db, session.tenantId);
    const { rows: usageRows } = await db.query<{ children: string; staff: string }>(
      "SELECT children, staff FROM app.saas_usage_counts($1)",
      [session.tenantId],
    );
    const children = Number(usageRows[0]?.children ?? 0);
    const staff = Number(usageRows[0]?.staff ?? 0);
    const docs = await db.query<{ doc_type: SecurityDocType; status: string; confirmed_at: string | Date | null }>(
      `SELECT doc_type, status, confirmed_at FROM security_compliance_docs
        WHERE tenant_id = $1 ORDER BY doc_type`,
      [session.tenantId],
    );
    const plan = sub?.plan_code ?? "free";
    const limits = {
      maxChildren: sub?.max_children ?? PLAN_RULES.free.maxChildren,
      maxStaff: sub?.max_staff ?? PLAN_RULES.free.maxStaff,
      aiMinutes: sub?.ai_minutes ?? PLAN_RULES.free.aiMinutes,
    };
    return {
      planCode: plan,
      status: sub?.status ?? "none",
      billingProvider: sub?.billing_provider ?? "mock",
      trialEndsAt: sub?.trial_ends_at ? new Date(sub.trial_ends_at).toISOString() : null,
      limits,
      usage: { children, staff },
      childCheck: checkLimit(children, limits.maxChildren),
      staffCheck: checkLimit(staff, limits.maxStaff),
      features: sub?.features ?? PLAN_RULES.free.features,
      securityDocs: docs.rows.map((r) => ({
        docType: r.doc_type,
        status: r.status,
        confirmedAt: r.confirmed_at ? new Date(r.confirmed_at).toISOString() : null,
      })),
    };
  });
}

/** 플랜 전환 (mock). 실결제 없음 — owner/manager만, 동일 플랜 금지. */
export async function changePlan(
  session: Session,
  nextPlan: PlanCode,
): Promise<{ ok: boolean; error?: string }> {
  if (session.role !== "owner" && session.role !== "manager") {
    return { ok: false, error: "owner_only" };
  }
  return withSession(session, async (db) => {
    const sub = await loadSubscription(db, session.tenantId);
    const current = sub?.plan_code ?? "free";
    if (!canChangePlan(current, nextPlan)) {
      return { ok: false, error: "same_plan" };
    }
    if (sub) {
      // 유효 구독 unique 제약(tring/active 1개) 때문에 기존 구독을 만료 처리하고 새로 생성한다.
      await db.query(
        `UPDATE tenant_subscriptions SET status = 'canceled'
          WHERE tenant_id = $1 AND status IN ('trialing', 'active')`,
        [session.tenantId],
      );
    }
    await db.query(
      `INSERT INTO tenant_subscriptions (tenant_id, plan_code, status, billing_provider, changed_by)
       VALUES ($1, $2, 'active', 'mock', $3)`,
      [session.tenantId, nextPlan, session.userId],
    );
    return { ok: true };
  });
}

/** 보안문서 확인 상태 갱신 (owner/manager 전용). */
export async function confirmSecurityDoc(
  session: Session,
  docType: SecurityDocType,
): Promise<{ ok: boolean; error?: string }> {
  if (!SECURITY_DOC_TYPES.includes(docType)) return { ok: false, error: "unknown_doc" };
  if (session.role !== "owner" && session.role !== "manager") {
    return { ok: false, error: "owner_only" };
  }
  return withSession(session, async (db) => {
    await db.query(
      `UPDATE security_compliance_docs SET status = 'confirmed'
        WHERE tenant_id = $1 AND doc_type = $2`,
      [session.tenantId, docType],
    );
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------
// 셀프 온보딩 — 신규 테넌트 + 원장 계정 + 기본 사업 6종 + trial 구독 + 보안문서.
// RLS 우회를 위해 관리자 커넥션으로 단일 트랜잭션 실행.
// ---------------------------------------------------------------------------

const globalForAdmin = globalThis as unknown as { khcenterAdminPool?: pg.Pool };

function adminPool(): pg.Pool {
  if (globalForAdmin.khcenterAdminPool) return globalForAdmin.khcenterAdminPool;
  const url = process.env.ADMIN_DATABASE_URL;
  if (!url) throw new Error("ADMIN_DATABASE_URL is required");
  const dbUrl = new URL(url);
  dbUrl.pathname = "/khcenter_mvp";
  const created = new pg.Pool({ connectionString: dbUrl.toString(), max: 2 });
  globalForAdmin.khcenterAdminPool = created;
  return created;
}

function hashPassword(password: string): string {
  const salt = randomUUID().replace(/-/g, "");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

const DEFAULT_BUSINESS_PRESETS = [
  { code: "dev_rehab", name: "발달재활", category: "voucher", cycle: "evoucher_3period", badge: "sage", order: 1 },
  { code: "infant_dev", name: "영유아발달지원", category: "local", cycle: "evoucher_3period", badge: "blue", order: 2 },
  { code: "edu_office", name: "교육청 바우처", category: "edu", cycle: "monthly", badge: "lavender", order: 3 },
  { code: "child_psy", name: "아동·청소년 심리지원", category: "local", cycle: "evoucher_3period", badge: "coral", order: 4 },
  { code: "private", name: "일반 자비", category: "private", cycle: "immediate", badge: "sand", order: 5 },
  { code: "school_support", name: "학교지원", category: "school", cycle: "term", badge: "amber", order: 6 },
] as const;

export type OnboardingInput = {
  centerName: string;
  ownerName: string;
  ownerEmail: string;
  ownerPassword: string;
};

export type OnboardingResult = { ok: true; tenantId: string; planCode: PlanCode } | { ok: false; error: string };

export async function selfOnboard(input: OnboardingInput): Promise<OnboardingResult> {
  const name = input.centerName.trim();
  const ownerName = input.ownerName.trim();
  const email = input.ownerEmail.trim().toLowerCase();
  if (name.length < 2 || ownerName.length < 2) return { ok: false, error: "invalid_name" };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "invalid_email" };
  if (input.ownerPassword.length < 8) return { ok: false, error: "weak_password" };

  const admin = adminPool();
  const client = await admin.connect();
  try {
    await client.query("BEGIN");
    const dupe = await client.query("SELECT 1 FROM users WHERE lower(email) = $1", [email]);
    if (dupe.rowCount && dupe.rowCount > 0) {
      await client.query("ROLLBACK");
      return { ok: false, error: "email_taken" };
    }
    const tenantId = randomUUID();
    const userId = randomUUID();
    await client.query("INSERT INTO tenants (id, name) VALUES ($1, $2)", [tenantId, name]);
    await client.query(
      `INSERT INTO users (id, tenant_id, email, name, password_hash)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, tenantId, email, ownerName, hashPassword(input.ownerPassword)],
    );
    await client.query(
      "INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1, $2, 'owner', 'active')",
      [tenantId, userId],
    );
    for (const preset of DEFAULT_BUSINESS_PRESETS) {
      await client.query(
        `INSERT INTO service_types (tenant_id, code, name, category, billing_cycle, badge_key, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [tenantId, preset.code, preset.name, preset.category, preset.cycle, preset.badge, preset.order],
      );
    }
    await client.query(
      `INSERT INTO tenant_subscriptions (tenant_id, plan_code, status, billing_provider, trial_ends_at)
       VALUES ($1, 'starter', 'trialing', 'mock', now() + interval '30 days')`,
      [tenantId],
    );
    for (const docType of SECURITY_DOC_TYPES) {
      await client.query(
        "INSERT INTO security_compliance_docs (tenant_id, doc_type, status) VALUES ($1, $2, 'pending')",
        [tenantId, docType],
      );
    }
    await client.query("SELECT app.seed_consent_documents($1)", [tenantId]);
    await client.query("SELECT app.seed_audit_guard_rules_defaults($1)", [tenantId]);
    await client.query("SELECT app.seed_audit_checklist_defaults($1)", [tenantId]);
    await client.query("COMMIT");
    return { ok: true, tenantId, planCode: "starter" };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** 온보딩 완료 후 사용 가능 여부 판단 (게이팅 헬퍼 재사용). */
export function canUseFeature(plan: PlanCode, feature: string): boolean {
  return isFeatureEnabled(plan, feature);
}
