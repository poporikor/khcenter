export type ServiceGrade = {
  code: string;
  label: string;
  incomeBasis: string;
  governmentSupport: number;
  selfPay: number;
};

export const PROFILE_BILLING_CYCLES = [
  "evoucher_3period",
  "monthly",
  "term",
  "immediate",
] as const;

export const SERVICE_CATEGORIES = ["voucher", "local", "edu", "school", "private"] as const;

// Fixed §4.9.5 palette. Never add a free-form color.
export const SERVICE_BADGE_KEYS = [
  "sage",
  "blue",
  "lavender",
  "coral",
  "sand",
  "amber",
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
    errors.unitPrice = "unitPrice";
  }
  if (!isIsoDate(input.effectiveFrom)) {
    errors.effectiveFrom = "effectiveFrom";
  }
  if (input.monthlySessionLimit && !isPositiveInt(input.monthlySessionLimit)) {
    errors.monthlySessionLimit = "monthlySessionLimit";
  } else if (input.monthlySessionLimit && Number(input.monthlySessionLimit) > 200) {
    errors.monthlySessionLimit = "monthlySessionLimit";
  }
  if (input.termSessionLimit && !isPositiveInt(input.termSessionLimit)) {
    errors.termSessionLimit = "termSessionLimit";
  } else if (input.termSessionLimit && Number(input.termSessionLimit) > 500) {
    errors.termSessionLimit = "termSessionLimit";
  }
  if (!PROFILE_BILLING_CYCLES.some((cycle) => cycle === input.billingCycle)) {
    errors.billingCycle = "billingCycle";
  }
  if (!input.formSet.trim() || input.formSet.length > 200) errors.formSet = "formSet";

  const items = parseRecordItems(input.recordItems);
  if (items.length === 0 || items.length > 30 || items.some((item) => item.length > 40)) {
    errors.recordItems = "recordItems";
  }

  const grades = input.grades.filter((row) =>
    [row.label, row.incomeBasis, row.governmentSupport, row.selfPay].some((value) =>
      value.trim(),
    ),
  );
  if (grades.length === 0) {
    errors.grades = "gradesRequired";
  } else if (grades.length > 20) {
    errors.grades = "gradesTooMany";
  } else {
    for (const row of grades) {
      if (!row.label.trim() || !row.incomeBasis.trim()) {
        errors.grades = "gradeIncomplete";
        break;
      }
      if (!isNonNegativeInt(row.governmentSupport || "0") || !isNonNegativeInt(row.selfPay || "0")) {
        errors.grades = "gradeMoney";
        break;
      }
    }
  }

  return errors;
}

export function assertBadgeKey(value: string) {
  return SERVICE_BADGE_KEYS.some((key) => key === value);
}
