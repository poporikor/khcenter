import type { AppointmentStatus, NoteStatus } from "./data";

const KST = "Asia/Seoul";
const DEFAULT_LOCALE = "ko";

type DateLocale = string;

export function formatTime(date: Date, locale: DateLocale = DEFAULT_LOCALE) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: KST,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatDate(date: Date, locale: DateLocale = DEFAULT_LOCALE) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: KST,
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

export function formatDateWithYear(date: Date, locale: DateLocale = DEFAULT_LOCALE) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: KST,
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

export function formatDateTime(date: Date, locale: DateLocale = DEFAULT_LOCALE) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: KST,
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function kstDateKey(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: KST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Date-only strings are calendar values; format them in UTC so no timezone shifts the day. */
export function formatDateOnly(value: string, locale: DateLocale = DEFAULT_LOCALE) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatBirthDate(value: string, locale: DateLocale = DEFAULT_LOCALE) {
  return formatDateOnly(value, locale);
}

export function ageFromBirthDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const now = new Date(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: KST,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date()),
  );
  let age = now.getFullYear() - year;
  if (now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day)) age -= 1;
  return age;
}

export const APPOINTMENT_STATUS_STYLE: Record<
  AppointmentStatus,
  { label: string; symbol: string }
> = {
  scheduled: { label: "예정", symbol: "•" },
  done: { label: "완료", symbol: "✓" },
  no_show: { label: "결석", symbol: "✕" },
  canceled: { label: "취소", symbol: "–" },
};

export const NOTE_STATUS_STYLE: Record<NoteStatus, { label: string; symbol: string }> = {
  draft: { label: "초안", symbol: "!" },
  review: { label: "검토", symbol: "•" },
  approved: { label: "승인", symbol: "✓" },
};

export { CLIENT_STATUS_LABEL } from "./validation";
