"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { StatusMessage } from "@/components/status-message";
import { AUDIO_ACCEPT, AUDIO_MAX_BYTES, AUDIO_MAX_SECONDS, validateAudio } from "@/lib/audio";
import type { VoiceDraft } from "@/lib/data";
import { NOTE_TEXT_FIELDS } from "@/lib/notes";
import { transcribe } from "@/lib/transcribe";

const MODEL_LABEL = { browser: "브라우저 음성 인식", mock: "예시(더미) 변환", manual: "직접 입력" } as const;
const TEXTAREA_CLASS =
  "w-full rounded-lg border border-line bg-white px-3 py-3 text-base leading-relaxed text-ink-900 placeholder:text-ink-500 focus-visible:border-sage-600 focus-visible:bg-sage-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ivory";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
};
type Msg = { tone: "info" | "success" | "error"; text: string } | null;

const FALLBACK = "아래 칸에 직접 입력해 주세요.";

export function VoiceMemo({ appointmentId, drafts }: { appointmentId: string; drafts: VoiceDraft[] }) {
  const [text, setText] = useState("");
  const [savedText, setSavedText] = useState("");
  const [message, setMessage] = useState<Msg>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<string>("activity");
  const [history, setHistory] = useState(drafts);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const heard = useRef("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const toTextBox = (msg: Msg) => {
    setMessage(msg);
    textRef.current?.focus();
  };

  async function keep(fields: { audio?: Blob; source?: string; duration?: number; transcript: string; model: string }) {
    const body = new FormData();
    if (fields.audio) body.set("audio", fields.audio, "memo");
    body.set("source", fields.source ?? "recording");
    body.set("duration", String(fields.duration ?? ""));
    body.set("transcript", fields.transcript);
    body.set("model", fields.model);
    const response = await fetch(`/api/notes/${appointmentId}/memo`, { method: "POST", body });
    const result = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; draftId?: string };
    if (!response.ok || !result.ok) throw new Error(result.error ?? "보관하지 못했습니다.");
    return result;
  }

  async function convert(audio: Blob, source: "recording" | "upload", duration?: number) {
    setBusy(true);
    setMessage({ tone: "info", text: "텍스트로 옮기는 중입니다…" });
    let converted: Awaited<ReturnType<typeof transcribe>> | null = null;
    try {
      converted = await transcribe(audio, source === "recording" ? heard.current : "");
    } catch {
      converted = null;
    }
    let stored = true;
    try {
      const result = await keep({
        audio,
        source,
        duration,
        transcript: converted?.text ?? "",
        model: converted?.model ?? "manual",
      });
      if (converted && result.draftId) {
        const entry: VoiceDraft = {
          id: result.draftId,
          transcript: converted.text,
          model: converted.model,
          hasAudio: true,
          createdAt: new Date().toISOString(),
        };
        setHistory((list) => [entry, ...list]);
      }
    } catch {
      stored = false;
    }
    setBusy(false);
    if (converted) {
      const next = converted.text;
      setText((current) => (current.trim() ? `${current.trim()}\n${next}` : next));
      setSavedText(next);
      setMessage({
        tone: "success",
        text: `${MODEL_LABEL[converted.model]}로 옮겼어요. ${stored ? "원본 파일도 보관했어요." : "파일 보관은 실패했어요."} 내용을 확인하고 고쳐 주세요.`,
      });
    } else {
      toTextBox({
        tone: "error",
        text: `텍스트로 옮기지 못했어요. ${stored ? "파일은 보관했어요." : "파일 보관도 실패했어요."} ${FALLBACK}`,
      });
    }
  }

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toTextBox({ tone: "error", text: `이 브라우저는 녹음을 지원하지 않아요. 오디오 파일을 올리거나 ${FALLBACK}` });
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toTextBox({ tone: "error", text: `마이크를 쓸 수 없어요(권한 거부 또는 마이크 없음). 오디오 파일을 올리거나 ${FALLBACK}` });
      return;
    }
    heard.current = "";
    const chunks: Blob[] = [];
    const media = new MediaRecorder(stream);
    recorder.current = media;
    media.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    const startedAt = Date.now();
    media.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (timer.current) clearInterval(timer.current);
      recognition.current?.stop();
      recognition.current = null;
      setRecording(false);
      const blob = new Blob(chunks, { type: media.mimeType || "audio/webm" });
      const length = Math.min(AUDIO_MAX_SECONDS, Math.round((Date.now() - startedAt) / 1000));
      // Give the browser recognizer a moment to deliver its last words.
      setTimeout(() => void convert(blob, "recording", length), 500);
    };

    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (Speech) {
      try {
        const rec = new Speech();
        rec.lang = "ko-KR";
        rec.continuous = true;
        rec.interimResults = false;
        rec.onresult = (event) => {
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            if (event.results[i].isFinal) heard.current += `${event.results[i][0].transcript} `;
          }
        };
        rec.onerror = () => undefined; // falls back to the mock conversion
        rec.start();
        recognition.current = rec;
      } catch {
        recognition.current = null;
      }
    }

    media.start();
    setSeconds(0);
    setRecording(true);
    setMessage({ tone: "info", text: `녹음 중입니다. 최대 ${AUDIO_MAX_SECONDS}초, 핵심 3가지만 말해 주세요.` });
    timer.current = setInterval(() => {
      setSeconds((value) => {
        if (value + 1 >= AUDIO_MAX_SECONDS && media.state === "recording") media.stop();
        return value + 1;
      });
    }, 1000);
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const problem = validateAudio({ size: file.size, type: file.type, head });
    if (problem) {
      toTextBox({ tone: "error", text: `${problem} ${FALLBACK}` });
      return;
    }
    await convert(file, "upload");
  }

  async function keepText() {
    setBusy(true);
    try {
      const result = await keep({ transcript: text.trim(), model: "manual" });
      setSavedText(text);
      if (result.draftId) {
        const entry: VoiceDraft = {
          id: result.draftId,
          transcript: text.trim(),
          model: "manual",
          hasAudio: false,
          createdAt: new Date().toISOString(),
        };
        setHistory((list) => [entry, ...list]);
      }
      setMessage({ tone: "success", text: "원문 메모를 보관했어요." });
    } catch {
      setMessage({ tone: "error", text: "원문을 보관하지 못했어요. 내용은 이 화면에 그대로 남아 있습니다." });
    }
    setBusy(false);
  }

  function paste() {
    const field = document.getElementById(target) as HTMLTextAreaElement | null;
    if (!field || !text.trim()) return;
    field.value = field.value.trim() ? `${field.value.trim()}\n${text.trim()}` : text.trim();
    field.focus();
    field.scrollIntoView({ block: "center" });
    const label = NOTE_TEXT_FIELDS.find((item) => item.key === target)?.label;
    setMessage({ tone: "success", text: `${label} 칸 끝에 붙였어요. 필요한 만큼 나눠 옮기고 다듬은 뒤 저장해 주세요.` });
  }

  const minutes = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <section aria-labelledby="voice-title" className="space-y-4 rounded-2xl border border-ivory-300 bg-white p-4 sm:p-6">
      <div>
        <h2 id="voice-title" className="font-display text-xl font-bold text-ink-900">
          음성·메모로 시작하기 <span className="text-base font-semibold text-ink-700">(초안 · 확정 전)</span>
        </h2>
        <p className="mt-2 text-base text-ink-700">
          말하거나 적은 내용이 아래 칸에 <strong>원문 그대로</strong> 들어갑니다. AI가 쓴 글이 아니고 여섯 칸에 자동으로 나누지 않아요. 직접 옮겨 주세요.
        </p>
        <p className="mt-2 rounded-lg bg-ivory-100 px-3 py-2 text-base text-ink-900">
          아동 음성은 민감정보입니다. 브라우저 음성 인식은 음성을 브라우저 제공업체 서버로 보낼 수 있어요. 시험 단계라 실제 아동 데이터에는 쓰지 마세요.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        {recording ? (
          <Button type="button" variant="destructive" size="lg" className="w-full sm:w-auto" onClick={() => recorder.current?.stop()}>
            녹음 끝내기 <span role="timer" aria-label={`녹음 시간 ${minutes}`}>{minutes} / 1:00</span>
          </Button>
        ) : (
          <Button type="button" size="lg" className="w-full sm:w-auto" disabled={busy} onClick={startRecording}>
            녹음 시작
          </Button>
        )}
        <label className="relative inline-flex h-14 w-full cursor-pointer items-center justify-center rounded-full border border-line bg-white px-7 text-lg font-semibold text-sage-700 hover:bg-sage-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 sm:w-auto">
          오디오 파일 올리기
          <input
            type="file"
            accept={AUDIO_ACCEPT}
            className="absolute inset-0 cursor-pointer opacity-0"
            disabled={busy || recording}
            aria-label={`오디오 파일 올리기 (${AUDIO_MAX_BYTES / 1024 / 1024}MB 이하)`}
            onChange={(event) => {
              void onFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
      </div>

      {message ? <StatusMessage tone={message.tone}>{message.text}</StatusMessage> : null}

      <div className="space-y-2">
        <Label htmlFor="voice-memo-text" className="text-base">
          원문 메모 (직접 입력도 됩니다)
        </Label>
        <textarea
          id="voice-memo-text"
          ref={textRef}
          rows={5}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="예: 낱말 카드로 3어문 두 번 스스로 말함. 눈맞춤 좋아짐. 다음엔 '왜?' 질문 넣기."
          className={TEXTAREA_CLASS}
        />
        <Button type="button" variant="outline" disabled={busy || !text.trim() || text === savedText} onClick={keepText} className="w-full sm:w-auto">
          원문 보관하기
        </Button>
      </div>

      <div className="space-y-2">
        <Label htmlFor="voice-target" className="text-base">
          원문을 옮길 칸
        </Label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Select id="voice-target" value={target} onChange={(event) => setTarget(event.target.value)} className="sm:max-w-56">
            {NOTE_TEXT_FIELDS.map((field) => (
              <option key={field.key} value={field.key}>
                {field.label}
              </option>
            ))}
          </Select>
          <Button type="button" disabled={!text.trim()} onClick={paste} className="w-full sm:w-auto">
            선택한 칸 끝에 붙이기
          </Button>
        </div>
      </div>

      {history.length > 0 ? (
        <div>
          <h3 className="text-base font-semibold text-ink-900">보관한 원문</h3>
          <ul className="mt-2 space-y-2">
            {history.slice(0, 3).map((draft) => (
              <li key={draft.id} className="rounded-lg border border-ivory-300 bg-ivory-100 p-3">
                <p className="text-base text-ink-700">
                  {new Date(draft.createdAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}{" "}
                  · {MODEL_LABEL[draft.model]}
                  {draft.hasAudio ? " · 파일 보관" : ""}
                </p>
                <p className="mt-1 line-clamp-2 text-base text-ink-900">{draft.transcript}</p>
                <Button type="button" variant="ghost" size="sm" className="mt-1 text-base" onClick={() => setText(draft.transcript)}>
                  이 원문 불러오기
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
