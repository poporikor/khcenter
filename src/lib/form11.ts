// Pure helpers for [서식 제11호] 발달재활서비스 제공 기록지(월) print views & audit CSV export.
// No DB or Next.js imports so unit tests can load it directly.

export const BLANK_BIRTH_DATE = "________";
export const BLANK_TEXT = "—";
export const FORM11_TITLE_LABEL = "[서식 제11호] 발달재활서비스 제공 기록지(월)";

export type SessionSignatureSummaryInput = {
  guardian?: { signedAt?: string | null; contentSha256?: string | null } | null;
  provider?: { signedAt?: string | null; contentSha256?: string | null } | null;
};

export type MonthlyForm11SessionLike = {
  appointmentId: string;
  startAt: Date | string;
  endAt: Date | string;
  signatures: SessionSignatureSummaryInput;
};

export type MonthlyForm11Summary = {
  totalSessions: number;
  totalMinutes: number;
  signedBothCount: number;
  signedGuardianCount: number;
  signedProviderCount: number;
  missingGuardianCount: number;
  missingProviderCount: number;
  missingAnySignatureCount: number;
  missingSignatureSessionIds: string[];
};

export function calcDurationMinutes(startAt: Date | string, endAt: Date | string): number {
  const start = startAt instanceof Date ? startAt.getTime() : new Date(startAt).getTime();
  const end = endAt instanceof Date ? endAt.getTime() : new Date(endAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round((end - start) / 60_000);
}

export function formatBirthDateOrBlank(birthDate?: string | null): string {
  const trimmed = (birthDate ?? "").trim();
  if (!trimmed) return BLANK_BIRTH_DATE;
  return trimmed.slice(0, 10);
}

export function maskBirthDateForAudit(birthDate?: string | null, mask = false): string {
  const trimmed = (birthDate ?? "").trim();
  if (!trimmed) return "";
  const iso = trimmed.slice(0, 10);
  if (!mask) return iso;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return `${iso.slice(0, 4)}-**-**`;
  return "****-**-**";
}

export function resolveServiceLocation(room?: string | null, orgAddress?: string | null): string {
  const r = (room ?? "").trim();
  if (r) return r;
  const addr = (orgAddress ?? "").trim();
  if (addr) return addr;
  return "";
}

export function isDualSignatureMissing(signatures: SessionSignatureSummaryInput): boolean {
  return !signatures.guardian || !signatures.provider;
}

export function summarizeMonthlySessions(
  sessions: readonly MonthlyForm11SessionLike[],
): MonthlyForm11Summary {
  let totalMinutes = 0;
  let signedBothCount = 0;
  let signedGuardianCount = 0;
  let signedProviderCount = 0;
  let missingGuardianCount = 0;
  let missingProviderCount = 0;
  const missingSignatureSessionIds: string[] = [];

  for (const s of sessions) {
    totalMinutes += calcDurationMinutes(s.startAt, s.endAt);
    const hasGuardian = Boolean(s.signatures?.guardian);
    const hasProvider = Boolean(s.signatures?.provider);

    if (hasGuardian) signedGuardianCount += 1;
    else missingGuardianCount += 1;

    if (hasProvider) signedProviderCount += 1;
    else missingProviderCount += 1;

    if (hasGuardian && hasProvider) signedBothCount += 1;
    else missingSignatureSessionIds.push(s.appointmentId);
  }

  return {
    totalSessions: sessions.length,
    totalMinutes,
    signedBothCount,
    signedGuardianCount,
    signedProviderCount,
    missingGuardianCount,
    missingProviderCount,
    missingAnySignatureCount: missingSignatureSessionIds.length,
    missingSignatureSessionIds,
  };
}

export function buildMonthlyRangeUtcBounds(monthKey: string): {
  startIso: string;
  endIso: string;
} | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) return null;
  const [yearStr, monthStr] = monthKey.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    startIso: `${year}-${pad(month)}-01T00:00:00+09:00`,
    endIso: `${nextYear}-${pad(nextMonth)}-01T00:00:00+09:00`,
  };
}

export function formatKstDate(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatKstClock(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
}

export const AUDIT_SESSION_CSV_HEADERS = [
  "사업",
  "아동",
  "이용자생년월일",
  "치료사",
  "제공일",
  "시작시간",
  "종료시간",
  "총제공시간(분)",
  "제공장소",
  "출결",
  "일지상태",
  "버전",
  "보호자서명여부",
  "보호자서명시각",
  "보호자서명해시",
  "제공인력서명여부",
  "제공인력서명시각",
  "제공인력서명해시",
] as const;

export type AuditSessionCsvInput = {
  serviceName: string;
  clientName: string;
  clientBirthDate: string | null;
  therapistName: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  room: string | null;
  orgAddress?: string | null;
  status: string;
  noteStatus: string | null;
  noteVersion: number | null;
  guardianSignedAt: string | null;
  guardianContentSha256: string | null;
  providerSignedAt: string | null;
  providerContentSha256: string | null;
};

export function buildAuditSessionCsvRow(
  row: AuditSessionCsvInput,
  options: { maskPii: boolean; maskName: (name: string, mask: boolean) => string },
): (string | number)[] {
  const location = resolveServiceLocation(row.room, row.orgAddress);
  return [
    row.serviceName,
    options.maskName(row.clientName, options.maskPii),
    maskBirthDateForAudit(row.clientBirthDate, options.maskPii),
    row.therapistName,
    row.sessionDate,
    row.startTime,
    row.endTime,
    row.durationMinutes,
    location,
    row.status,
    row.noteStatus ?? "미작성",
    row.noteVersion ?? "",
    row.guardianSignedAt ? "Y" : "N",
    row.guardianSignedAt ?? "",
    row.guardianContentSha256 ?? "",
    row.providerSignedAt ? "Y" : "N",
    row.providerSignedAt ?? "",
    row.providerContentSha256 ?? "",
  ];
}
