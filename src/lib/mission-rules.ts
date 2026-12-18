// Pure play-mission rules — AI-11 (docs/m3-intelligence-design.md §4).
// No DB access: inputs come from session_notes.content (domain·goal) only.

export type MissionStatus = "draft" | "approved" | "sent" | "done" | "skipped";

export const MAX_MISSION_MINUTES = 5;

// 도메인별 5분 이하 놀이 템플릿. Unknown domains fall back to the default set.
const MISSION_TEMPLATES: Record<string, { title: string; instruction: string; minutes: number }[]> = {
  speech: [
    { title: "그림 카드 말하기", instruction: "그림 카드 3장을 보고 낱말을 말해요.", minutes: 5 },
    { title: "거울 입 모양 따라하기", instruction: "거울을 보며 입 모양을 따라 말해요.", minutes: 3 },
  ],
  language: [
    { title: "책 그림 이야기 만들기", instruction: "그림책 한 장을 보고 한 문장으로 이야기해요.", minutes: 5 },
    { title: "무엇이 숨었을까?", instruction: "방 안에서 정해진 단어를 찾아 이름을 말해요.", minutes: 4 },
  ],
  social: [
    { title: "번갈아 차례 놀이", instruction: "가족과 블록을 한 개씩 번갈아 쌓아요.", minutes: 5 },
    { title: "인사 연습", instruction: "아침저녁 인사를 직접 해봐요.", minutes: 2 },
  ],
  play: [
    { title: "소꿉놀이 대화", instruction: "인형과 함께 대화하며 놀아요.", minutes: 5 },
  ],
  sensory: [
    { title: "촉감 카드 찾기", instruction: "여러 촉감 재료 중 같은 느낌을 찾아요.", minutes: 4 },
  ],
};

const DEFAULT_TEMPLATES = MISSION_TEMPLATES.speech;

export type MissionSuggestion = {
  title: string;
  instruction: string;
  domain: string;
  durationMinutes: number;
};

export function suggestMissions(domain: string, goal: string, count = 3): MissionSuggestion[] {
  const templates = MISSION_TEMPLATES[domain] ?? DEFAULT_TEMPLATES;
  const suggestions = templates.map((template) => ({
    ...template,
    domain,
    durationMinutes: Math.min(template.minutes, MAX_MISSION_MINUTES),
  }));
  // Goal text steers the instruction so the suggestion feels tied to the note.
  if (goal.trim()) {
    return suggestions.map((s) => ({
      ...s,
      instruction: `${s.instruction} (목표: ${goal.trim().slice(0, 30)})`,
    }));
  }
  return suggestions.slice(0, Math.max(1, count));
}

export function validateMissionInput(input: { title: string; durationMinutes: number }): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.title.trim() || input.title.trim().length > 200) errors.title = "title";
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 1 || input.durationMinutes > MAX_MISSION_MINUTES) {
    errors.durationMinutes = "duration";
  }
  return errors;
}

// draft → approved(원장·실장) → sent(발송) → done(완료, 노트 연결) | skipped
const MISSION_TRANSITIONS: Record<MissionStatus, MissionStatus[]> = {
  draft: ["draft", "approved", "skipped"],
  approved: ["approved", "sent", "skipped"],
  sent: ["sent", "done", "skipped"],
  done: ["done"],
  skipped: ["skipped"],
};

export function canTransitionMission(from: MissionStatus, to: MissionStatus): boolean {
  return MISSION_TRANSITIONS[from]?.includes(to) ?? false;
}
