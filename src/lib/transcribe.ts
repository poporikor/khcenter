export type Transcript = { text: string; model: "browser" };

// The whole STT seam: swap this one function for a server call later.
// `live` is what the browser's speech recognition heard while recording (it cannot read files).
export type Transcribe = (audio: Blob, live?: string) => Promise<Transcript>;

// No server STT yet: with nothing heard it rejects, so the screen asks for typing. Never invent text.
export const transcribe: Transcribe = async (_audio, live) => {
  const heard = live?.trim();
  if (!heard) throw new Error("음성을 글자로 옮기지 못했습니다.");
  return { text: heard, model: "browser" };
};
