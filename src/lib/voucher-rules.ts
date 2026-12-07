export type VoucherExpiryState = "ok" | "soon" | "expired";

const isIsoDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

function dayDiff(from: string, to: string) {
  const a = new Date(`${from}T00:00:00Z`).getTime();
  const b = new Date(`${to}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function voucherExpiryState(
  expiresOn: string,
  remaining: number,
  today: string,
): VoucherExpiryState {
  if (remaining <= 0) return "expired";
  const diff = dayDiff(today, expiresOn);
  if (diff < 0) return "expired";
  if (diff <= 30) return "soon";
  return "ok";
}

export type VoucherAccountInput = {
  gradeCode: string;
  periodStart: string;
  periodEnd: string;
  monthlyLimit: string;
  remainingSessions: string;
  expiresOn: string;
};

export function validateVoucherAccountInput(input: VoucherAccountInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.gradeCode) errors.gradeCode = "gradeRequired";
  if (!isIsoDate(input.periodStart)) errors.periodStart = "periodStart";
  if (!isIsoDate(input.periodEnd)) errors.periodEnd = "periodEnd";
  if (isIsoDate(input.periodStart) && isIsoDate(input.periodEnd) && input.periodEnd < input.periodStart) {
    errors.periodEnd = "periodReversed";
  }
  if (!/^\d+$/.test(input.monthlyLimit) || Number(input.monthlyLimit) <= 0) {
    errors.monthlyLimit = "monthlyLimit";
  }
  if (!/^\d+$/.test(input.remainingSessions)) {
    errors.remainingSessions = "remaining";
  }
  if (!isIsoDate(input.expiresOn)) errors.expiresOn = "expiresOn";
  if (isIsoDate(input.periodStart) && isIsoDate(input.expiresOn) && input.expiresOn < input.periodStart) {
    errors.expiresOn = "expiresBeforeStart";
  }
  return errors;
}

export function validateDeduction(amount: string, remaining: number): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!/^\d+$/.test(amount) || Number(amount) <= 0) {
    errors.amount = "amountInvalid";
  } else if (Number(amount) > remaining) {
    errors.amount = "amountOver";
  }
  return errors;
}
