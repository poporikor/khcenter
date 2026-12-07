export type ExpectedAmount = {
  clientId: string;
  clientName: string;
  expected: number;
};

export type PaidAmount = {
  clientId: string;
  paid: number;
};

export type PaymentSummaryRow = {
  clientId: string;
  clientName: string;
  expected: number;
  paid: number;
  unpaid: number;
};

export type PaymentSummary = {
  rows: PaymentSummaryRow[];
  totalExpected: number;
  totalPaid: number;
  totalUnpaid: number;
};

export function expectedSessionAmount(
  category: string,
  unitPrice: number,
  selfPay: number | null | undefined,
) {
  if (category === "private") return Math.max(0, unitPrice);
  return Math.max(0, selfPay ?? 0);
}

export function summarizeMonth(
  expectedRows: ExpectedAmount[],
  paidRows: PaidAmount[],
): PaymentSummary {
  const byClient = new Map<string, PaymentSummaryRow>();
  for (const row of expectedRows) {
    const current = byClient.get(row.clientId) ?? {
      clientId: row.clientId,
      clientName: row.clientName,
      expected: 0,
      paid: 0,
      unpaid: 0,
    };
    current.expected += Math.max(0, row.expected);
    byClient.set(row.clientId, current);
  }
  for (const row of paidRows) {
    const current = byClient.get(row.clientId);
    if (current) current.paid += Math.max(0, row.paid);
  }
  const rows = [...byClient.values()]
    .map((row) => ({ ...row, unpaid: Math.max(0, row.expected - row.paid) }))
    .sort((a, b) => a.clientName.localeCompare(b.clientName, "ko"));
  return {
    rows,
    totalExpected: rows.reduce((sum, row) => sum + row.expected, 0),
    totalPaid: rows.reduce((sum, row) => sum + row.paid, 0),
    totalUnpaid: rows.reduce((sum, row) => sum + row.unpaid, 0),
  };
}

export function formatWon(value: number) {
  return `${new Intl.NumberFormat("ko-KR").format(value)}원`;
}

export function currentMonthKey(today = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
  })
    .format(today)
    .slice(0, 7);
}

export function isMonthKey(value: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function shiftMonthKey(month: string, delta: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

export function monthLabel(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return `${year}년 ${monthNumber}월`;
}

export function monthBounds(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const start = `${month}-01`;
  const next = new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 10);
  return { start, next };
}
