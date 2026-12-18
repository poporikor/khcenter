// M5 확장 순수 규칙 (PRD v1.8 §8.1 M5 · VC-10 · §4.2.1).
// 계좌 마스킹·오픈뱅킹 mock 거래 대사 매칭·교육청 청구 서식 집계. DB/IO 없음.
// 금융결제원 오픈뱅킹 실연동 금지 — provider는 mock 고정.

/** 계좌번호 마스킹: 뒤 4자리만 남기고 나머지는 * 로. 4자 이하는 전체 마스킹. */
export function maskAccountNumber(accountNumber: string): string {
  const trimmed = accountNumber.replace(/[^0-9A-Za-z-]/g, "");
  if (trimmed.length <= 4) return "*".repeat(trimmed.length);
  return "*".repeat(trimmed.length - 4) + trimmed.slice(-4);
}

export type MockTransaction = {
  id: string;
  amount: number;
  txnDate: string; // YYYY-MM-DD
  accountMasked: string;
  counterparty?: string;
};

export type MatchCandidate = {
  id: string;
  amount: number;
  paidOn: string; // YYYY-MM-DD
  clientAccountMasked?: string | null;
};

export type MatchResult =
  | { matched: true; paymentId: string; rule: "exact" | "date_window" }
  | { matched: false; rule: null };

const DAY_MS = 24 * 60 * 60 * 1000;

function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(a) - Date.parse(b)) / DAY_MS);
}

/**
 * 오픈뱅킹 mock 거래 대사 매칭 규칙:
 * 1) 금액이 일치해야 한다.
 * 2) exact — 마스킹 계좌가 후보의 계좌와 같고 paidOn 당일.
 * 3) date_window — paidOn ±3일 이내이고 (계좌 일치 우선, 그다음 날짜 근접).
 * 매칭 실패 시 rule null. 불변 — 원본 배열을 바꾸지 않는다.
 */
export function matchTransaction(txn: MockTransaction, candidates: MatchCandidate[]): MatchResult {
  const eligible = candidates.filter((c) => c.amount === txn.amount);
  const byAccount = txn.accountMasked
    ? eligible.filter((c) => c.clientAccountMasked === txn.accountMasked)
    : [];
  const exact = byAccount.find((c) => dayDiff(txn.txnDate, c.paidOn) === 0);
  if (exact) return { matched: true, paymentId: exact.id, rule: "exact" };

  const pool = byAccount.length > 0 ? byAccount : eligible;
  const inWindow = pool
    .map((c) => ({ c, diff: Math.abs(dayDiff(txn.txnDate, c.paidOn)) }))
    .filter((e) => e.diff <= 3)
    .sort((a, b) => a.diff - b.diff);
  const best = inWindow[0];
  if (best) return { matched: true, paymentId: best.c.id, rule: "date_window" };
  return { matched: false, rule: null };
}

export type EduClaimRow = {
  officeCode: string;
  periodMonth: string; // YYYY-MM
  clientName: string;
  sessions: number;
  amount: number;
};

export type EduClaimSummary = {
  officeCode: string;
  periodMonth: string;
  itemCount: number;
  totalSessions: number;
  totalAmount: number;
  rows: EduClaimRow[];
};

/** 교육청 청구 서식 집계: 사업코드·청구월로 행을 걸러 합산한다. */
export function aggregateEduClaim(
  rows: EduClaimRow[],
  officeCode: string,
  periodMonth: string,
): EduClaimSummary {
  const filtered = rows.filter((r) => r.officeCode === officeCode && r.periodMonth === periodMonth);
  return {
    officeCode,
    periodMonth,
    itemCount: filtered.length,
    totalSessions: filtered.reduce((sum, r) => sum + r.sessions, 0),
    totalAmount: filtered.reduce((sum, r) => sum + r.amount, 0),
    rows: filtered,
  };
}

/** 교육청 서식 표시용 아동명 마스킹(성명 2번째 글자 마스킹) — 개인정보 최소 노출. */
export function maskClientName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= 1) return "*";
  return trimmed[0] + "*".repeat(trimmed.length - 1);
}
