export type FormState = { errors?: Record<string, string> };

export const CLIENT_STATUS_OPTIONS = [
  { value: "prospect", label: "상담 전" },
  { value: "active", label: "이용 중" },
  { value: "closed", label: "종결" },
] as const;

export const GENDER_OPTIONS = [
  { value: "", label: "선택 안 함" },
  { value: "female", label: "여" },
  { value: "male", label: "남" },
  { value: "other", label: "기타" },
] as const;

export const AGE_GROUP_OPTIONS = [
  { value: "child", label: "아동" },
  { value: "adult", label: "성인" },
] as const;

export const RELATION_OPTIONS = [
  { value: "mother", label: "모" },
  { value: "father", label: "부" },
  { value: "legal_rep", label: "법정대리인" },
  { value: "grandparent", label: "조부모" },
  { value: "self", label: "본인" },
  { value: "other", label: "기타" },
] as const;

const labelMap = (options: readonly { value: string; label: string }[]) =>
  Object.fromEntries(options.map(({ value, label }) => [value, label]));

export const CLIENT_STATUS_LABEL = labelMap(CLIENT_STATUS_OPTIONS);
export const GENDER_LABEL = labelMap(GENDER_OPTIONS);
export const AGE_GROUP_LABEL = labelMap(AGE_GROUP_OPTIONS);
export const RELATION_LABEL = labelMap(RELATION_OPTIONS);

const CLIENT_STATUS_VALUES = new Set<string>(CLIENT_STATUS_OPTIONS.map((option) => option.value));
const GENDER_VALUES = new Set<string>(GENDER_OPTIONS.map((option) => option.value));
const AGE_GROUP_VALUES = new Set<string>(AGE_GROUP_OPTIONS.map((option) => option.value));
const RELATION_VALUES = new Set<string>(RELATION_OPTIONS.map((option) => option.value));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isUuid(value: string) {
  return UUID_RE.test(value);
}

export function canManageClients(role: string) {
  return role === "owner" || role === "manager";
}

function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function isPhone(value: string) {
  if (!/^[0-9+\-()\s]+$/.test(value)) return false;
  const digits = value.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

export type ClientInput = {
  name: string;
  birthDate: string;
  gender: string;
  ageGroup: string;
  status: string;
  primaryStaffId: string;
  referralSource: string;
  memo: string;
};

export function validateClientInput(input: ClientInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = input.name.trim();

  if (!name) errors.name = "이름을 입력해 주세요.";
  else if (name.length > 80) errors.name = "이름은 80자 이내로 입력해 주세요.";

  if (!input.birthDate) errors.birthDate = "생년월일을 입력해 주세요.";
  else if (!isIsoDate(input.birthDate))
    errors.birthDate = "생년월일을 YYYY-MM-DD 형식으로 입력해 주세요.";
  else if (input.birthDate > todayIso())
    errors.birthDate = "생년월일은 오늘보다 미래일 수 없습니다.";

  if (input.gender && !GENDER_VALUES.has(input.gender)) errors.gender = "성별을 다시 선택해 주세요.";
  if (!AGE_GROUP_VALUES.has(input.ageGroup)) errors.ageGroup = "아동·성인 구분을 선택해 주세요.";
  if (!CLIENT_STATUS_VALUES.has(input.status)) errors.status = "상태를 다시 선택해 주세요.";
  if (input.primaryStaffId && !isUuid(input.primaryStaffId))
    errors.primaryStaffId = "담당 치료사를 다시 선택해 주세요.";
  if (input.referralSource.length > 200)
    errors.referralSource = "유입 경로는 200자 이내로 입력해 주세요.";
  if (input.memo.length > 2000) errors.memo = "메모는 2000자 이내로 입력해 주세요.";

  return errors;
}

export type GuardianInput = {
  name: string;
  relation: string;
  phone: string;
  email: string;
};

export function validateGuardianInput(input: GuardianInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = input.name.trim();

  if (!name) errors.name = "보호자 이름을 입력해 주세요.";
  else if (name.length > 80) errors.name = "이름은 80자 이내로 입력해 주세요.";

  if (!RELATION_VALUES.has(input.relation)) errors.relation = "관계를 다시 선택해 주세요.";
  if (input.phone && !isPhone(input.phone))
    errors.phone = "연락처는 숫자 7~15자리로 입력해 주세요.";
  if (input.email && (!EMAIL_RE.test(input.email) || input.email.length > 120))
    errors.email = "이메일 형식을 확인해 주세요.";

  return errors;
}
