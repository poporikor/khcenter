import type { Session } from "./auth";
import { withSession } from "./db";
import type { BillingCycle, ServiceCategory, ServiceType } from "./services";
import type { ServiceGrade } from "./service-profile-rules";

export type ServiceProfileVersion = {
  id: string;
  version: number;
  effectiveFrom: string;
  unitPrice: number;
  grades: ServiceGrade[];
  monthlySessionLimit: number | null;
  termSessionLimit: number | null;
  billingCycle: BillingCycle;
  formSet: string;
  recordItems: string[];
  createdAt: Date;
};

export type OverlapRule = {
  otherName: string;
  sameAreaOnly: boolean;
  serviceArea: string | null;
  conflictsArea: string | null;
  serviceAreaLabel: string | null;
  conflictsAreaLabel: string | null;
  note: string | null;
};

export type ServiceProfile = {
  serviceType: ServiceType;
  versions: ServiceProfileVersion[];
  current: ServiceProfileVersion | null;
  overlaps: OverlapRule[];
};

type RawVersion = {
  version_id: string;
  version: number;
  effective_from: string;
  unit_price: number;
  grade_table: ServiceGrade[];
  monthly_session_limit: number | null;
  term_session_limit: number | null;
  billing_cycle: BillingCycle;
  form_set: string;
  record_items: string[];
  created_at: Date;
};

const mapVersion = (row: RawVersion): ServiceProfileVersion => ({
  id: row.version_id,
  version: row.version,
  effectiveFrom: row.effective_from,
  unitPrice: row.unit_price,
  grades: Array.isArray(row.grade_table) ? row.grade_table : [],
  monthlySessionLimit: row.monthly_session_limit,
  termSessionLimit: row.term_session_limit,
  billingCycle: row.billing_cycle,
  formSet: row.form_set,
  recordItems: row.record_items ?? [],
  createdAt: row.created_at,
});

export async function listServiceProfiles(session: Session): Promise<ServiceProfile[]> {
  return withSession(session, async (db) => {
    const versions = await db.query<
      RawVersion & {
        service_type_id: string;
        code: string;
        name: string;
        category: ServiceCategory;
        settlement_unit: "per_session";
        badge_key: string;
        sort_order: number;
      }
    >(
      `SELECT
         st.id AS service_type_id, st.code, st.name, st.category, st.settlement_unit,
         st.badge_key, st.sort_order,
         v.id AS version_id, v.version,
         to_char(v.effective_from, 'YYYY-MM-DD') AS effective_from,
         v.unit_price, v.grade_table, v.monthly_session_limit, v.term_session_limit,
         v.billing_cycle, v.form_set, v.record_items, v.created_at
       FROM service_types st
       LEFT JOIN service_profile_versions v
         ON v.service_type_id = st.id AND v.tenant_id = st.tenant_id
       WHERE st.active
       ORDER BY st.sort_order, st.name, v.effective_from DESC, v.version DESC`,
    );

    const overlaps = await db.query<{
      service_type_id: string;
      other_name: string;
      same_area_only: boolean;
      service_area: string | null;
      conflicts_area: string | null;
      service_area_label: string | null;
      conflicts_area_label: string | null;
      note: string | null;
    }>(
      `SELECT r.service_type_id, other.name AS other_name, r.same_area_only,
              r.service_area, sa.label AS service_area_label,
              r.conflicts_area, ca.label AS conflicts_area_label, r.note
       FROM service_overlap_rules r
       JOIN service_types other
         ON other.id = r.conflicts_with_service_type_id AND other.tenant_id = r.tenant_id
       LEFT JOIN service_areas sa ON sa.tenant_id = r.tenant_id AND sa.code = r.service_area
       LEFT JOIN service_areas ca ON ca.tenant_id = r.tenant_id AND ca.code = r.conflicts_area
       ORDER BY other.sort_order, other.name`,
    );

    const byType = new Map<string, ServiceProfile>();
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    for (const row of versions.rows) {
      let profile = byType.get(row.service_type_id);
      if (!profile) {
        profile = {
          serviceType: {
            id: row.service_type_id,
            code: row.code,
            name: row.name,
            category: row.category,
            settlementUnit: row.settlement_unit,
            billingCycle: row.billing_cycle,
            badgeKey: row.badge_key,
            sortOrder: row.sort_order,
          },
          versions: [],
          current: null,
          overlaps: [],
        };
        byType.set(row.service_type_id, profile);
      }
      if (!row.version_id) continue;
      const version = mapVersion(row);
      profile.versions.push(version);
      if (!profile.current && version.effectiveFrom <= today) profile.current = version;
    }

    for (const rule of overlaps.rows) {
      byType.get(rule.service_type_id)?.overlaps.push({
        otherName: rule.other_name,
        sameAreaOnly: rule.same_area_only,
        serviceArea: rule.service_area,
        conflictsArea: rule.conflicts_area,
        serviceAreaLabel: rule.service_area_label,
        conflictsAreaLabel: rule.conflicts_area_label,
        note: rule.note,
      });
    }

    return [...byType.values()].sort((a, b) => a.serviceType.sortOrder - b.serviceType.sortOrder);
  });
}

export async function getProfileVersion(
  session: Session,
  serviceTypeId: string,
  onDate: string,
): Promise<ServiceProfileVersion | null> {
  return withSession(session, async (db) => {
    const result = await db.query<RawVersion>(
      `SELECT id AS version_id, version, to_char(effective_from, 'YYYY-MM-DD') AS effective_from,
              unit_price, grade_table, monthly_session_limit, term_session_limit,
              billing_cycle, form_set, record_items, created_at
       FROM service_profile_versions
       WHERE service_type_id = $1 AND effective_from <= $2::date
       ORDER BY effective_from DESC, version DESC
       LIMIT 1`,
      [serviceTypeId, onDate],
    );
    return result.rows[0] ? mapVersion(result.rows[0]) : null;
  });
}
