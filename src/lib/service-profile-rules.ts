export type ServiceGrade = {
  code: string;
  label: string;
  incomeBasis: string;
  governmentSupport: number;
  selfPay: number;
};

export const PROFILE_BILLING_CYCLES = [
  { value: "evoucher_3period", label: "3구간 청구" },
  { value: "monthly", label: "월 청구" },
  { value: "term", label: "학기 청구" },
  { value: "immediate", label: "수납 즉시" },
] as const;

export const SERVICE_CATEGORY_OPTIONS = [
  { value: "voucher", label: "바우처" },
  { value: "local", label: "지역·심리" },
  { value: "edu", label: "교육청" },
  { value: "school", label: "학교" },
  { value: "private", label: "자비" },
] as const;

export const SERVICE_CATEGORY_LABEL: Record<string, string> = Object.fromEntries(
  SERVICE_CATEGORY_OPTIONS.map((option) => [option.value, option.label]),
);

// Fixed §4.9.5 palette. Never add a free-form color.
export const SERVICE_BADGE_OPTIONS = [
  { value: "sage", label: "연둣빛" },
  { value: "blue", label: "하늘빛" },
  { value: "lavender", label: "라벤더" },
  { value: "coral", label: "코랄" },
  { value: "sand", label: "모래빛" },
  { value: "amber", label: "호박빛" },
] as const;

const BADGE_CLASS: Record<string, string> = {
  sage: "bg-biz-rehab-bg text-biz-rehab-ink",
  blue: "bg-biz-infant-bg text-biz-infant-ink",
  lavender: "bg-biz-edu-bg text-biz-edu-ink",
  coral: "bg-biz-psy-bg text-biz-psy-ink",
  sand: "bg-biz-private-bg text-biz-private-ink",
  amber: "bg-biz-school-bg text-biz-school-ink",
};

export function serviceBadgeClass(key: string) {
  return BADGE_CLASS[key] ?? "bg-ivory-100 text-ink-700";
}

export type GradeInput = {
  code?: string;
  label: string;
  incomeBasis: string;
  governmentSupport: string;
  selfPay: string;
};

export type ProfileInput = {
  unitPrice: string;
  effectiveFrom: string;
  monthlySessionLimit: string;
  termSessionLimit: string;
  billingCycle: string;
  formSet: string;
  recordItems: string;
  grades: GradeInput[];
};

const isIsoDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const isNonNegativeInt = (value: string) => /^\d+$/.test(value);
const isPositiveInt = (value: string) => /^\d+$/.test(value) && Number(value) > 0;

export function parseRecordItems(value: string) {
  return value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function parseGrades(rows: GradeInput[]): ServiceGrade[] {
  return rows
    .filter((row) =>
      [row.label, row.incomeBasis, row.governmentSupport, row.selfPay].some((value) =>
        value.trim(),
      ),
    )
    .map((row, index) => ({
      code: row.code?.trim() || `G${index + 1}`,
      label: row.label.trim(),
      incomeBasis: row.incomeBasis.trim(),
      governmentSupport: Number(row.governmentSupport || 0),
      selfPay: Number(row.selfPay || 0),
    }));
}

export function validateProfileInput(input: ProfileInput): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!isNonNegativeInt(input.unitPrice) || Number(input.unitPrice) > 100_000_000) {
    errors.unitPrice = "단가는 0~100,000,000원 사이 숫자로 입력해 주세요.";
  }
  if (!isIsoDate(input.effectiveFrom)) {
    errors.effectiveFrom = "적용일을 YYYY-MM-DD 형식으로 입력해 주세요.";
  }
  if (input.monthlySessionLimit && !isPositiveInt(input.monthlySessionLimit)) {
    errors.monthlySessionLimit = "월 회기 한도는 1 이상 숫자로 입력해 주세요.";
  } else if (input.monthlySessionLimit && Number(input.monthlySessionLimit) > 200) {
    errors.monthlySessionLimit = "월 회기 한도는 200 이하로 입력해 주세요.";
  }
  if (input.termSessionLimit && !isPositiveInt(input.termSessionLimit)) {
    errors.termSessionLimit = "학기 회기 한도는 1 이상 숫자로 입력해 주세요.";
  } else if (input.termSessionLimit && Number(input.termSessionLimit) > 500) {
    errors.termSessionLimit = "학기 회기 한도는 500 이하로 입력해 주세요.";
  }
  if (!PROFILE_BILLING_CYCLES.some((cycle) => cycle.value === input.billingCycle)) {
    errors.billingCycle = "청구 묶음 주기를 다시 선택해 주세요.";
  }
  if (!input.formSet.trim()) errors.formSet = "서식 세트를 입력해 주세요.";
  else if (input.formSet.length > 200) errors.formSet = "서식 세트는 200자 이내로 입력해 주세요.";

  const items = parseRecordItems(input.recordItems);
  if (items.length === 0) errors.recordItems = "기록 항목을 하나 이상 입력해 주세요.";
  else if (items.length > 30) errors.recordItems = "기록 항목은 30개 이내로 입력해 주세요.";
  else if (items.some((item) => item.length > 40)) {
    errors.recordItems = "기록 항목은 각 40자 이내로 입력해 주세요.";
  }

  const grades = input.grades.filter((row) =>
    [row.label, row.incomeBasis, row.governmentSupport, row.selfPay].some((value) =>
      value.trim(),
    ),
  );
  if (grades.length === 0) {
    errors.grades = "등급표를 하나 이상 입력해 주세요.";
  } else if (grades.length > 20) {
    errors.grades = "등급표는 20행 이내로 입력해 주세요.";
  } else {
    for (const [index, row] of grades.entries()) {
      if (!row.label.trim() || !row.incomeBasis.trim()) {
        errors.grades = `${index + 1}번째 등급의 이름과 소득기준을 입력해 주세요.`;
        break;
      }
      if (!isNonNegativeInt(row.governmentSupport || "0") || !isNonNegativeInt(row.selfPay || "0")) {
        errors.grades = `${index + 1}번째 등급의 지원금·본인부담을 0 이상 숫자로 입력해 주세요.`;
        break;
      }
    }
  }

  return errors;
}

export function assertBadgeKey(value: string) {
  return SERVICE_BADGE_OPTIONS.some((option) => option.value === value);
}
