export const KST_TIMESTAMP_SUFFIX = "+09:00";
export const WEEKDAYS = [
  { value: 0, label: "일", key: "sun" },
  { value: 1, label: "월", key: "mon" },
  { value: 2, label: "화", key: "tue" },
  { value: 3, label: "수", key: "wed" },
  { value: 4, label: "목", key: "thu" },
  { value: 5, label: "금", key: "fri" },
  { value: 6, label: "토", key: "sat" },
] as const;

// Months start on Monday like the week view; Sunday closes the grid.
export const WEEKDAY_ORDER_MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0] as const;

export const SCHEDULE_STATUS_OPTIONS = [
  { value: "scheduled", label: "예정" },
  { value: "done", label: "완료" },
  { value: "no_show", label: "결석" },
  { value: "canceled", label: "취소" },
] as const;

export type ScheduleStatus = (typeof SCHEDULE_STATUS_OPTIONS)[number]["value"];
export type AppointmentKind = "regular" | "single" | "makeup";
export type RepeatMode = "single" | "weekly";

export const SCHEDULE_STATUS_VALUES = new Set<string>(
  SCHEDULE_STATUS_OPTIONS.map((option) => option.value),
);

export function isDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isTimeOnly(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function dateUtc(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function dateKeyFromUtc(utc: number) {
  return new Date(utc).toISOString().slice(0, 10);
}

export function addDays(value: string, days: number) {
  return dateKeyFromUtc(dateUtc(value) + days * 86400000);
}

export function startOfWeek(value: string) {
  const utc = dateUtc(value);
  const weekday = new Date(utc).getUTCDay();
  return dateKeyFromUtc(utc - ((weekday + 6) % 7) * 86400000);
}

export function startOfMonth(value: string) {
  return `${value.slice(0, 7)}-01`;
}

export function nextMonthStart(value: string) {
  const [year, month] = value.split("-").map(Number);
  const next = new Date(Date.UTC(year, month, 1));
  return next.toISOString().slice(0, 10);
}

export function monthGridDates(anchor: string) {
  const end = addDays(startOfWeek(addDays(nextMonthStart(anchor), -1)), 7);
  const days: string[] = [];
  for (let day = startOfWeek(startOfMonth(anchor)); day < end; day = addDays(day, 1)) {
    days.push(day);
  }
  return days;
}

export function shiftMonth(value: string, delta: number) {
  const [year, month] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 10);
}

export function weekdayLabel(value: string) {
  return WEEKDAYS[new Date(`${value}T00:00:00${KST_TIMESTAMP_SUFFIX}`).getDay()].label;
}

export function weekdayKey(value: string) {
  return WEEKDAYS[new Date(`${value}T00:00:00${KST_TIMESTAMP_SUFFIX}`).getDay()].key;
}

export function kstTodayKey(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function kstTimeKey(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  return `${hour === "24" ? "00" : hour}:${minute}`;
}

export function kstTimestamp(date: string, time: string) {
  return new Date(`${date}T${time}:00${KST_TIMESTAMP_SUFFIX}`);
}

export function formatKstDateTime(date: Date) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function weeklyOccurrenceDates(startDate: string, weekdays: number[], until: string) {
  if (!isDateOnly(startDate) || !isDateOnly(until) || startDate > until) return [];
  const allowed = new Set(weekdays);
  const first = dateUtc(startDate);
  const last = dateUtc(until);
  const dates: string[] = [];
  for (let cursor = first; cursor <= last && dates.length < 500; cursor += 86400000) {
    if (allowed.has(new Date(cursor).getUTCDay())) {
      dates.push(dateKeyFromUtc(cursor));
    }
  }
  return dates;
}

export type Occurrence = { date: string; startAt: Date; endAt: Date };

export function buildOccurrences(input: {
  date: string;
  startTime: string;
  durationMinutes: number;
  repeat: RepeatMode;
  weekdays: number[];
  until: string;
}): Occurrence[] {
  const dates =
    input.repeat === "weekly"
      ? weeklyOccurrenceDates(input.date, input.weekdays, input.until)
      : [input.date];
  return dates.map((date) => {
    const startAt = kstTimestamp(date, input.startTime);
    return {
      date,
      startAt,
      endAt: new Date(startAt.getTime() + input.durationMinutes * 60000),
    };
  });
}

export type ScheduleInput = {
  clientId: string;
  staffId: string;
  room: string;
  date: string;
  startTime: string;
  durationMinutes: number;
  repeat: RepeatMode;
  weekdays: number[];
  until: string;
  makeupForId?: string;
};

export function validateScheduleInput(input: ScheduleInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!uuid.test(input.clientId)) errors.clientId = "아동을 선택해 주세요.";
  if (!uuid.test(input.staffId)) errors.staffId = "담당 치료사를 선택해 주세요.";
  if (input.room.length > 40) errors.room = "치료실 이름은 40자 이내로 입력해 주세요.";

  if (!isDateOnly(input.date)) errors.date = "날짜를 YYYY-MM-DD 형식으로 입력해 주세요.";
  if (!isTimeOnly(input.startTime)) errors.startTime = "시작 시각을 HH:MM 형식으로 입력해 주세요.";
  if (
    !Number.isInteger(input.durationMinutes) ||
    input.durationMinutes < 10 ||
    input.durationMinutes > 240
  ) {
    errors.durationMinutes = "회기 길이는 10분에서 240분 사이로 입력해 주세요.";
  }

  if (input.repeat !== "single" && input.repeat !== "weekly") {
    errors.repeat = "반복 방식을 선택해 주세요.";
  } else if (input.repeat === "weekly") {
    if (input.weekdays.length === 0) {
      errors.weekdays = "반복할 요일을 하나 이상 선택해 주세요.";
    } else if (input.weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
      errors.weekdays = "요일 값을 다시 선택해 주세요.";
    }
    if (!isDateOnly(input.until)) {
      errors.until = "반복 종료일을 입력해 주세요.";
    } else if (isDateOnly(input.date) && input.until < input.date) {
      errors.until = "반복 종료일은 시작일보다 빠를 수 없습니다.";
    } else if (
      weeklyOccurrenceDates(input.date, input.weekdays, input.until).length === 0
    ) {
      errors.weekdays = "선택한 요일에 해당하는 회기가 없습니다.";
    }
  }

  if (input.makeupForId !== undefined && !uuid.test(input.makeupForId)) {
    errors.form = "보강할 원래 회기를 찾을 수 없습니다.";
  }

  return errors;
}
