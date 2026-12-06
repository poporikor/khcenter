export const AUDIO_MAX_BYTES = 10 * 1024 * 1024;
export const AUDIO_MAX_SECONDS = 60;

export type AudioKind = "webm" | "ogg" | "wav" | "mp3" | "mp4";

const MIME_KIND: Record<string, AudioKind> = {
  "audio/webm": "webm",
  "video/webm": "webm",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "mp4",
  "audio/x-m4a": "mp4",
};

export const AUDIO_ACCEPT = ".webm,.ogg,.wav,.mp3,.m4a,.mp4,audio/*";

export function baseMime(type: string) {
  return type.split(";")[0].trim().toLowerCase();
}

// The header bytes decide the real format; the declared type must agree.
export function sniffAudio(head: Uint8Array): AudioKind | null {
  const at = (i: number, text: string) => [...text].every((ch, k) => head[i + k] === ch.charCodeAt(0));
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "webm";
  if (at(0, "OggS")) return "ogg";
  if (at(0, "RIFF") && at(8, "WAVE")) return "wav";
  if (at(0, "ID3") || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) return "mp3";
  if (at(4, "ftyp")) return "mp4";
  return null;
}

export function validateAudio(file: { size: number; type: string; head: Uint8Array }): string | null {
  if (file.size <= 0) return "빈 파일입니다.";
  if (file.size > AUDIO_MAX_BYTES) return "파일이 너무 큽니다. 10MB 이하만 올릴 수 있어요.";
  const declared = MIME_KIND[baseMime(file.type)];
  if (!declared) return "오디오 파일(webm, ogg, wav, mp3, m4a)만 올릴 수 있어요.";
  if (sniffAudio(file.head) !== declared) return "파일 내용이 오디오 형식과 맞지 않습니다.";
  return null;
}

export function audioKind(type: string): AudioKind | null {
  return MIME_KIND[baseMime(type)] ?? null;
}
