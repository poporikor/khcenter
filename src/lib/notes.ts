export type NoteContent = {
  domain: string;
  domain_memo: string;
  goal: string;
  activity: string;
  child_response: string;
  evaluation: string;
  next_plan: string;
};

export const NOTE_TEXT_FIELDS = [
  { key: "goal", label: "목표", rows: 2, placeholder: "이번 회기의 목표" },
  { key: "activity", label: "활동", rows: 3, placeholder: "진행한 활동과 자료" },
  { key: "child_response", label: "아동 반응", rows: 3, placeholder: "아동이 보인 반응과 수행" },
  { key: "evaluation", label: "평가", rows: 2, placeholder: "목표 대비 평가" },
  { key: "next_plan", label: "다음 계획", rows: 2, placeholder: "다음 회기 계획" },
] as const satisfies readonly {
  key: keyof NoteContent;
  label: string;
  rows: number;
  placeholder: string;
}[];

export const NOTE_CONTENT_KEYS = [
  "domain",
  "domain_memo",
  ...NOTE_TEXT_FIELDS.map((field) => field.key),
] as const;

export const EMPTY_NOTE_CONTENT: NoteContent = {
  domain: "",
  domain_memo: "",
  goal: "",
  activity: "",
  child_response: "",
  evaluation: "",
  next_plan: "",
};

export function normalizeNoteContent(value: unknown): NoteContent {
  let parsed = value;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      parsed = {};
    }
  }
  const object = (parsed ?? {}) as Record<string, unknown>;
  return {
    domain: typeof object.domain === "string" ? object.domain : "",
    domain_memo: typeof object.domain_memo === "string" ? object.domain_memo : "",
    goal: typeof object.goal === "string" ? object.goal : "",
    activity: typeof object.activity === "string" ? object.activity : "",
    child_response: typeof object.child_response === "string" ? object.child_response : "",
    evaluation: typeof object.evaluation === "string" ? object.evaluation : "",
    next_plan: typeof object.next_plan === "string" ? object.next_plan : "",
  };
}

// Label/value rows for the printable sheet; blanks print as "—" so empty fields stay visible.
export function noteSheetRows(content: NoteContent, areaLabel: (code: string) => string) {
  const area = content.domain
    ? `${areaLabel(content.domain)}${content.domain === "other" && content.domain_memo ? ` (${content.domain_memo})` : ""}`
    : "";
  return [
    { label: "영역", value: area || "—" },
    ...NOTE_TEXT_FIELDS.map((field) => ({ label: field.label, value: content[field.key].trim() || "—" })),
  ];
}
