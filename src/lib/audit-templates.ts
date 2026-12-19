// 관할 지자체 자체 점검표 템플릿 레지스트리 (순수 모듈 — DB/Next 의존성 없음).
// 추후 타 지자체 확장 시 AUDIT_TEMPLATE_LIST / AUDIT_TEMPLATES에 항목만 추가한다.

export const AUDIT_TEMPLATE_CODES = ["jeju_2026", "jeju_seogwipo_2026", "default_2026"] as const;

export type AuditTemplateCode = (typeof AUDIT_TEMPLATE_CODES)[number];

export const DEFAULT_AUDIT_TEMPLATE_CODE: AuditTemplateCode = "jeju_2026";

export const DEFAULT_AUDIT_LAW_SOURCE = "장애아동 복지지원법 시행규칙";
export const VOUCHER_AUDIT_LAW_SOURCE = "사회서비스 이용 및 이용권 관리에 관한 법률";
export const CONSENT_FORM_LABEL = "[서식 제7호]";
export const GROWTH_REPORT_FORM_LABEL = "[서식 11-1호 · 제공(중간/종결) 보고서]";

export type AuditMunicipalityTemplate = {
  code: AuditTemplateCode;
  municipalityLabel: string;
  shortLabel: string;
  guidelineYear: number;
  guidelineTitle: string;
  lawSource: string;
  supportAgency: string | null;
  requiresDualSignaturePerSession: boolean;
  dualSignatureNotice: string | null;
  shareLinkDefaultLabel: string;
  description: string;
};

export const AUDIT_TEMPLATES: Record<AuditTemplateCode, AuditMunicipalityTemplate> = {
  jeju_2026: {
    code: "jeju_2026",
    municipalityLabel: "제주특별자치도 제주시",
    shortLabel: "제주시",
    guidelineYear: 2026,
    guidelineTitle: "2026 제주시 지도점검 자체 점검표",
    lawSource: `${DEFAULT_AUDIT_LAW_SOURCE} · ${VOUCHER_AUDIT_LAW_SOURCE}`,
    supportAgency: "제주지역사회서비스지원단",
    requiresDualSignaturePerSession: true,
    dualSignatureNotice: "제주지역사회서비스지원단 매 회기 제공인력·보호자 양측 서명 필수",
    shareLinkDefaultLabel: "2026 제주시 지도점검 열람용",
    description:
      "제주특별자치도 제주시 지도점검 기준(2026)입니다. 제주지역사회서비스지원단 지침에 따라 매 회기 양측 서명 확인 안내가 포함됩니다.",
  },
  jeju_seogwipo_2026: {
    code: "jeju_seogwipo_2026",
    municipalityLabel: "제주특별자치도 서귀포시",
    shortLabel: "서귀포시",
    guidelineYear: 2026,
    guidelineTitle: "2026 서귀포시 지도점검 자체 점검표",
    lawSource: `${DEFAULT_AUDIT_LAW_SOURCE} · ${VOUCHER_AUDIT_LAW_SOURCE}`,
    supportAgency: "제주지역사회서비스지원단",
    requiresDualSignaturePerSession: true,
    dualSignatureNotice: "제주지역사회서비스지원단 매 회기 제공인력·보호자 양측 서명 필수",
    shareLinkDefaultLabel: "2026 서귀포시 지도점검 열람용",
    description:
      "제주특별자치도 서귀포시 지도점검 기준(2026)입니다. 제주지역사회서비스지원단 지침에 따라 매 회기 양측 서명 확인 안내가 포함됩니다.",
  },
  default_2026: {
    code: "default_2026",
    municipalityLabel: "전국 표준 (보건복지부 기준)",
    shortLabel: "전국 표준",
    guidelineYear: 2026,
    guidelineTitle: "2026 보건복지부 표준 지도점검 자체 점검표",
    lawSource: DEFAULT_AUDIT_LAW_SOURCE,
    supportAgency: null,
    requiresDualSignaturePerSession: false,
    dualSignatureNotice: null,
    shareLinkDefaultLabel: "2026 지도점검 열람용",
    description:
      "보건복지부 전국 표준 지도점검 기준(2026)입니다. 지자체별 추가 지침이 없는 기관의 기본 점검표로 사용합니다.",
  },
};

export const AUDIT_TEMPLATE_LIST: readonly AuditMunicipalityTemplate[] = AUDIT_TEMPLATE_CODES.map(
  (code) => AUDIT_TEMPLATES[code],
);

export function isAuditTemplateCode(value: unknown): value is AuditTemplateCode {
  return typeof value === "string" && value in AUDIT_TEMPLATES;
}

export function getAuditTemplate(code?: string | null): AuditMunicipalityTemplate {
  if (code && isAuditTemplateCode(code)) {
    return AUDIT_TEMPLATES[code];
  }
  return AUDIT_TEMPLATES[DEFAULT_AUDIT_TEMPLATE_CODE];
}

/**
 * 자유텍스트 designated_municipality 값을 템플릿 코드로 매핑한다.
 * 빈 문자열이거나 제주시이면 기본값 'jeju_2026', 서귀포는 'jeju_seogwipo_2026', 그 외 지역은 'default_2026'.
 */
export function resolveTemplateCodeFromMunicipality(municipality?: string | null): AuditTemplateCode {
  const normalized = (municipality ?? "").trim();
  if (!normalized) return DEFAULT_AUDIT_TEMPLATE_CODE;
  if (normalized.includes("서귀포")) return "jeju_seogwipo_2026";
  if (normalized.includes("제주")) return "jeju_2026";
  return "default_2026";
}

export type AuditPackageSnapshotMeta = {
  templateCode: string;
  municipality_label: string;
  law_source: string;
  guideline_year: number;
  guideline_title: string;
  dual_signature_required: boolean;
};

export function buildAuditPackageSummaryMeta(
  template: AuditMunicipalityTemplate,
): AuditPackageSnapshotMeta {
  return {
    templateCode: template.code,
    municipality_label: template.municipalityLabel,
    law_source: template.lawSource,
    guideline_year: template.guidelineYear,
    guideline_title: template.guidelineTitle,
    dual_signature_required: template.requiresDualSignaturePerSession,
  };
}

export function readSnapshotMunicipalityMeta(
  snapshot: Record<string, unknown> | null | undefined,
  fallbackTemplateCode?: string | null,
): AuditPackageSnapshotMeta {
  const s = snapshot ?? {};
  const rawCode =
    typeof s.templateCode === "string" && s.templateCode.trim()
      ? s.templateCode.trim()
      : fallbackTemplateCode ?? DEFAULT_AUDIT_TEMPLATE_CODE;
  const fallback = getAuditTemplate(rawCode);

  const municipalityLabel =
    typeof s.municipality_label === "string" && s.municipality_label.trim()
      ? s.municipality_label.trim()
      : fallback.municipalityLabel;
  const lawSource =
    typeof s.law_source === "string" && s.law_source.trim()
      ? s.law_source.trim()
      : fallback.lawSource;
  const guidelineYear =
    typeof s.guideline_year === "number" && Number.isFinite(s.guideline_year)
      ? s.guideline_year
      : fallback.guidelineYear;
  const guidelineTitle =
    typeof s.guideline_title === "string" && s.guideline_title.trim()
      ? s.guideline_title.trim()
      : fallback.guidelineTitle;
  const dualSignatureRequired =
    typeof s.dual_signature_required === "boolean"
      ? s.dual_signature_required
      : fallback.requiresDualSignaturePerSession;

  return {
    templateCode: rawCode,
    municipality_label: municipalityLabel,
    law_source: lawSource,
    guideline_year: guidelineYear,
    guideline_title: guidelineTitle,
    dual_signature_required: dualSignatureRequired,
  };
}
