// M3 mock AI adapter (docs/m3-intelligence-design.md §3).
// Rule-based only: no paid LLM/STT calls. The provider boundary lives here so a
// paid LLM can be swapped in later behind the same generateReport signature.

export type ReportKind = "parent_monthly" | "weekly_improvement" | "growth_6m" | "guardian_package";

export type ReportSentenceContext = {
  clientName: string;
  periodLabel: string;
  sessionCount: number;
  scheduledCount: number;
  /** goal id → plain-language goal text. */
  goals: { goalId: string; text: string; latest: number | null; trend: "up" | "down" | "flat" | "none" }[];
  activities: string[];
  missions: string[];
};

// 용어 → 생활언어 사전 (코드 상수; §5.4 전문용어 금지).
export const TERMINOLOGY_DICTIONARY: Record<string, string> = {
  조음: "말소리 내기",
  조음장애: "말소리 어려움",
  음운: "말소리 규칙",
  음운론: "말소리 규칙",
  어휘: "단어",
  구문: "문장 만들기",
  문법: "문장 만들기",
  유창성: "말의 흐름",
  말더듬: "말의 흐름 어려움",
  산출: "말하기",
  수용어휘: "알아듣는 단어",
  표현어휘: "꺼내 쓰는 단어",
  실행기능: "생각 정리 능력",
  상호작용: "함께 놀기",
  프롬프트: "도움 주기",
  강화: "칭찬",
  목표어: "연습 낱말",
  평가: "확인",
  중재: "연습",
  프로토콜: "순서",
};

const FORBIDDEN_PATTERNS: RegExp[] = [
  /진단/,
  /예후/,
  /완치/,
  /치료\s*(가능|될 것|호전 보임)/,
  /장애/,
  /정상\s*(아동|범위|수준)/,
  /또래\s*(보다|에 비해|대비)/,
  /경도|중등도|중증/,
  /(확실|보장|단정)하/,
];

// §5.7 금지 출력 필터: 진단 단정·예후·완치·보호자 비교 표현을 문장 단위로 차단.
export function filterForbidden(sentences: string[]): { allowed: string[]; blocked: string[] } {
  const allowed: string[] = [];
  const blocked: string[] = [];
  for (const sentence of sentences) {
    (FORBIDDEN_PATTERNS.some((pattern) => pattern.test(sentence)) ? blocked : allowed).push(sentence);
  }
  return { allowed, blocked };
}

// Longer terms first so "표현어휘" wins over "어휘".
const DICTIONARY_ENTRIES = Object.entries(TERMINOLOGY_DICTIONARY).sort(
  ([a], [b]) => b.length - a.length,
);

export function toPlainLanguage(text: string): string {
  let result = text;
  for (const [term, plain] of DICTIONARY_ENTRIES) {
    result = result.split(term).join(plain);
  }
  return result;
}

const TREND_TEXT: Record<NonNullable<ReportSentenceContext["goals"][number]["trend"]>, string> = {
  up: "이전보다 조금 더 잘해요",
  down: "아직 흔들리지만 연습 중이에요",
  flat: "비슷한 수준을 꾸준히 연습했어요",
  none: "처음 기록을 만들었어요",
};

// Mock provider: template sentences from rule-computed context, terminology
// converted to plain language, forbidden claims filtered out.
export function generateReport(kind: ReportKind, context: ReportSentenceContext): {
  sentences: string[];
  model: "mock";
} {
  const sentences: string[] = [];
  sentences.push(
    `${context.clientName}의 ${context.periodLabel} 리포트예요.`,
  );
  sentences.push(
    `이번 달 ${context.scheduledCount}회 중 ${context.sessionCount}회에 참여했어요.`,
  );
  for (const goal of context.goals.slice(0, 3)) {
    sentences.push(
      toPlainLanguage(goal.text) + ` — ${TREND_TEXT[goal.trend]}.`,
    );
  }
  for (const activity of context.activities.slice(0, 2)) {
    sentences.push(`이런 활동을 했어요: ${toPlainLanguage(activity)}`);
  }
  for (const mission of context.missions.slice(0, 3)) {
    sentences.push(`집에서 이어갈 활동: ${mission} (5분)`);
  }
  sentences.push("궁금한 점은 담당 선생님과 상담해 주세요.");
  return { sentences: filterForbidden(sentences).allowed, model: "mock" };
}
