"use client";

import { useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { StatusMessage } from "@/components/status-message";
import { AUDIO_ACCEPT, AUDIO_MAX_BYTES, AUDIO_MAX_SECONDS, validateAudio } from "@/lib/audio";
import type { VoiceDraft } from "@/lib/data";
import { formatDateTime } from "@/lib/format";
import { formatMessage, getMessages } from "@/lib/i18n";
import { NOTE_TEXT_FIELDS } from "@/lib/notes";
import { transcribe } from "@/lib/transcribe";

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

export function VoiceMemo({ appointmentId, drafts }: { appointmentId: string; drafts: VoiceDraft[] }) {
  const { locale } = useLanguage();
  const m = getMessages(locale);
  const v = m.voice;
  const modelLabel = { browser: v.modelBrowser, mock: v.modelMock, manual: v.modelManual } as const;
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
  const elapsed = useRef(0);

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
    if (!response.ok || !result.ok) throw new Error(result.error ?? v.keepFailed);
    return result;
  }

  async function convert(audio: Blob, source: "recording" | "upload", duration?: number) {
    setBusy(true);
    setMessage({ tone: "info", text: v.converting });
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
        text: formatMessage(v.converted, {
          model: modelLabel[converted.model],
          kept: stored ? v.keptBoth : v.keptFailed,
        }),
      });
    } else {
      toTextBox({
        tone: "error",
        text: formatMessage(v.convertFailed, {
          stored: stored ? v.fileKept : v.fileFailed,
          fallback: v.fallback,
        }),
      });
    }
  }

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toTextBox({ tone: "error", text: formatMessage(v.noRecorder, { fallback: v.fallback }) });
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toTextBox({ tone: "error", text: formatMessage(v.noMic, { fallback: v.fallback }) });
      return;
    }
    heard.current = "";
    const chunks: Blob[] = [];
    const media = new MediaRecorder(stream);
    recorder.current = media;
    media.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    media.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (timer.current) clearInterval(timer.current);
      recognition.current?.stop();
      recognition.current = null;
      setRecording(false);
      const blob = new Blob(chunks, { type: media.mimeType || "audio/webm" });
      const length = Math.min(AUDIO_MAX_SECONDS, elapsed.current);
      // Give the browser recognizer a moment to deliver its last words.
      setTimeout(() => void convert(blob, "recording", length), 500);
    };

    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (Speech) {
      try {
        const rec = new Speech();
        rec.lang = locale;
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
    elapsed.current = 0;
    setSeconds(0);
    setRecording(true);
    setMessage({
      tone: "info",
      text: formatMessage(v.recording, { seconds: AUDIO_MAX_SECONDS }),
    });
    timer.current = setInterval(() => {
      setSeconds((value) => {
        elapsed.current = value + 1;
        if (value + 1 >= AUDIO_MAX_SECONDS && media.state === "recording") media.stop();
        return value + 1;
      });
    }, 1000);
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const problemKey = validateAudio({ size: file.size, type: file.type, head });
    if (problemKey) {
      const problem =
        { audioEmpty: v.audioEmpty, audioTooLarge: v.audioTooLarge, audioUnsupported: v.audioUnsupported, audioMismatch: v.audioMismatch }[
          problemKey as "audioEmpty" | "audioTooLarge" | "audioUnsupported" | "audioMismatch"
        ] ?? problemKey;
      toTextBox({ tone: "error", text: formatMessage(v.validationProblem, { problem, fallback: v.fallback }) });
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
      setMessage({ tone: "success", text: v.keptText });
    } catch {
      setMessage({ tone: "error", text: v.keepTextFailed });
    }
    setBusy(false);
  }

  function paste() {
    const field = document.getElementById(target) as HTMLTextAreaElement | null;
    if (!field || !text.trim()) return;
    field.value = field.value.trim() ? `${field.value.trim()}\n${text.trim()}` : text.trim();
    field.focus();
    field.scrollIntoView({ block: "center" });
    const matched = NOTE_TEXT_FIELDS.find((item) => item.key === target);
    const label = matched ? m.noteFields[matched.key].label : target;
    setMessage({ tone: "success", text: formatMessage(v.pasted, { label }) });
  }

  const minutes = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <section aria-labelledby="voice-title" className="space-y-4 rounded-2xl border border-ivory-300 bg-white p-4 sm:p-6">
      <div>
        <h2 id="voice-title" className="font-display text-xl font-bold text-ink-900">
          {v.title} <span className="text-base font-semibold text-ink-700">{v.draftTag}</span>
        </h2>
        <p className="mt-2 text-base text-ink-700">
          {v.introBefore}
          <strong>{v.introStrong}</strong>
          {v.introAfter}
        </p>
        <p className="mt-2 rounded-lg bg-ivory-100 px-3 py-2 text-base text-ink-900">{v.privacy}</p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        {recording ? (
          <Button type="button" variant="destructive" size="lg" className="w-full sm:w-auto" onClick={() => recorder.current?.stop()}>
            {v.stop} <span role="timer" aria-label={formatMessage(v.timerAria, { time: minutes })}>{minutes} / 1:00</span>
          </Button>
        ) : (
          <Button type="button" size="lg" className="w-full sm:w-auto" disabled={busy} onClick={startRecording}>
            {v.start}
          </Button>
        )}
        <label className="relative inline-flex h-14 w-full cursor-pointer items-center justify-center rounded-full border border-line bg-white px-7 text-lg font-semibold text-sage-700 hover:bg-sage-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 sm:w-auto">
          {v.upload}
          <input
            type="file"
            accept={AUDIO_ACCEPT}
            className="absolute inset-0 cursor-pointer opacity-0"
            disabled={busy || recording}
            aria-label={formatMessage(v.uploadAria, { size: AUDIO_MAX_BYTES / 1024 / 1024 })}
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
          {v.memoLabel}
        </Label>
        <textarea
          id="voice-memo-text"
          ref={textRef}
          rows={5}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={v.memoPlaceholder}
          className={TEXTAREA_CLASS}
        />
        <Button type="button" variant="outline" disabled={busy || !text.trim() || text === savedText} onClick={keepText} className="w-full sm:w-auto">
          {v.keepText}
        </Button>
      </div>

      <div className="space-y-2">
        <Label htmlFor="voice-target" className="text-base">
          {v.targetLabel}
        </Label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Select id="voice-target" value={target} onChange={(event) => setTarget(event.target.value)} className="sm:max-w-56">
            {NOTE_TEXT_FIELDS.map((field) => (
              <option key={field.key} value={field.key}>
                {m.noteFields[field.key].label}
              </option>
            ))}
          </Select>
          <Button type="button" disabled={!text.trim()} onClick={paste} className="w-full sm:w-auto">
            {v.paste}
          </Button>
        </div>
      </div>

      {history.length > 0 ? (
        <div>
          <h3 className="text-base font-semibold text-ink-900">{v.historyTitle}</h3>
          <ul className="mt-2 space-y-2">
            {history.slice(0, 3).map((draft) => (
              <li key={draft.id} className="rounded-lg border border-ivory-300 bg-ivory-100 p-3">
                <p className="text-base text-ink-700">
                  {formatDateTime(new Date(draft.createdAt), locale)}{" "}
                  · {modelLabel[draft.model]}
                  {draft.hasAudio ? v.fileKeptTag : ""}
                </p>
                <p className="mt-1 line-clamp-2 text-base text-ink-900">{draft.transcript}</p>
                <Button type="button" variant="ghost" size="sm" className="mt-1 text-base" onClick={() => setText(draft.transcript)}>
                  {v.loadText}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
