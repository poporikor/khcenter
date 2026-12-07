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
  if (!input.gradeCode) errors.gradeCode = "등급을 선택해 주세요.";
  if (!isIsoDate(input.periodStart)) errors.periodStart = "이용 시작일을 확인해 주세요.";
  if (!isIsoDate(input.periodEnd)) errors.periodEnd = "이용 종료일을 확인해 주세요.";
  if (isIsoDate(input.periodStart) && isIsoDate(input.periodEnd) && input.periodEnd < input.periodStart) {
    errors.periodEnd = "이용 종료일은 시작일보다 빠를 수 없습니다.";
  }
  if (!/^\d+$/.test(input.monthlyLimit) || Number(input.monthlyLimit) <= 0) {
    errors.monthlyLimit = "월 한도는 1 이상 숫자로 입력해 주세요.";
  }
  if (!/^\d+$/.test(input.remainingSessions)) {
    errors.remainingSessions = "잔여 회기를 0 이상 숫자로 입력해 주세요.";
  }
  if (!isIsoDate(input.expiresOn)) errors.expiresOn = "소멸일을 확인해 주세요.";
  if (isIsoDate(input.periodStart) && isIsoDate(input.expiresOn) && input.expiresOn < input.periodStart) {
    errors.expiresOn = "소멸일은 이용 시작일보다 빠를 수 없습니다.";
  }
  return errors;
}

export function validateDeduction(amount: string, remaining: number): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!/^\d+$/.test(amount) || Number(amount) <= 0) {
    errors.amount = "차감 회기를 1 이상 숫자로 입력해 주세요.";
  } else if (Number(amount) > remaining) {
    errors.amount = "잔여 회기보다 많이 차감할 수 없습니다.";
  }
  return errors;
}
