import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const load = async (name) => {
  const out = ts.transpileModule(fs.readFileSync(path.resolve("src/lib", `${name}.ts`), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const file = path.join(os.tmpdir(), `khcenter-${name}-${process.pid}.mjs`);
  fs.writeFileSync(file, out);
  process.on("exit", () => fs.rmSync(file, { force: true }));
  return import(pathToFileURL(file).href);
};
const { validateAudio, sniffAudio, AUDIO_MAX_BYTES } = await load("audio");
const { transcribe, MOCK_TEXT } = await load("transcribe");

const head = (...bytes) => Uint8Array.from([...bytes, ...new Array(16 - bytes.length).fill(0)]);
const WEBM = head(0x1a, 0x45, 0xdf, 0xa3);
const WAV = Uint8Array.from([..."RIFF"].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0], [..."WAVE"].map((c) => c.charCodeAt(0)), [0, 0, 0, 0]));

test("audio validation: size and format", () => {
  assert.equal(validateAudio({ size: 5000, type: "audio/webm;codecs=opus", head: WEBM }), null);
  assert.equal(validateAudio({ size: 5000, type: "audio/wav", head: WAV }), null);
  assert.equal(validateAudio({ size: AUDIO_MAX_BYTES + 1, type: "audio/webm", head: WEBM }), "audioTooLarge");
  assert.equal(validateAudio({ size: 0, type: "audio/webm", head: WEBM }), "audioEmpty");
  assert.equal(validateAudio({ size: 100, type: "text/plain", head: head(0x68, 0x69) }), "audioUnsupported");
  // A renamed non-audio file must not pass on its declared type alone.
  assert.equal(validateAudio({ size: 100, type: "audio/webm", head: head(0x68, 0x69) }), "audioMismatch");
  assert.equal(validateAudio({ size: 100, type: "audio/wav", head: WEBM }), "audioMismatch");
  assert.equal(sniffAudio(head(0x4f, 0x67, 0x67, 0x53)), "ogg");
  assert.equal(sniffAudio(head(0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70)), "mp4");
});

test("mock conversion: whole flow returns labelled dummy text", async () => {
  const result = await transcribe(new Blob([new Uint8Array(4000)], { type: "audio/webm" }));
  assert.deepEqual(result, { text: MOCK_TEXT, model: "mock" });
  assert.ok(MOCK_TEXT.includes("예시 변환"), "dummy text says it is a dummy");
});

test("browser speech text wins when the browser heard something", async () => {
  const result = await transcribe(new Blob([new Uint8Array(10)]), " 오늘 낱말 카드 했어요 ");
  assert.deepEqual(result, { text: "오늘 낱말 카드 했어요", model: "browser" });
});

test("conversion failure rejects so the screen can fall back to typing", async () => {
  await assert.rejects(transcribe(new Blob([new Uint8Array(10)]), ""), /소리가 거의/);
});
