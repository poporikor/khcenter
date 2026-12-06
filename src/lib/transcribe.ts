export type Transcript = { text: string; model: "browser" | "mock" };

// The whole STT seam: swap this one function for a server call later.
// `live` is what the browser's speech recognition heard while recording (it cannot read files).
export type Transcribe = (audio: Blob, live?: string) => Promise<Transcript>;

export const MOCK_TEXT =
  "[예시 변환 · 더미 텍스트] 오늘 낱말 카드로 세 어문 문장 만들기를 했다. 두 번 스스로 말했고 눈맞춤이 좋아졌다. 다음에는 '왜?' 질문을 넣어 본다.";

// shortcut: dummy text, no real recognition. Replace with a server STT call when one is approved.
export const transcribe: Transcribe = async (audio, live) => {
  const heard = live?.trim();
  if (heard) return { text: heard, model: "browser" };
  if (audio.size < 1000) throw new Error("소리가 거의 들어 있지 않습니다.");
  return { text: MOCK_TEXT, model: "mock" };
};
