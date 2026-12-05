import type { AppointmentStatus, NoteStatus } from "./data";

const KST = "Asia/Seoul";

export function formatTime(date: Date) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: KST,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatDate(date: Date) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: KST,
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

export function formatDateWithYear(date: Date) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: KST,
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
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

export function formatBirthDate(value: string) {
  return value.slice(0, 10).replaceAll("-", ".");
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

export const CLIENT_STATUS_LABEL: Record<string, string> = {
  prospect: "상담 전",
  active: "이용 중",
  closed: "종결",
};
