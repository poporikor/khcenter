import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import pg from "pg";
import { ADMIN_URL, APP_DB, loadEnv } from "./env.mjs";

loadEnv();
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const PORT = Number(process.env.CDP_PORT ?? 9225);
const CHROME = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].find((candidate) => fs.existsSync(candidate));
const TENANT = "11111111-1111-4111-8111-111111111111";

const adminUrl = new URL(ADMIN_URL);
adminUrl.pathname = `/${APP_DB}`;
const db = new pg.Client({ connectionString: adminUrl.toString() });
await db.connect();

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "khcenter-verify-voice-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "about:blank",
  ],
  { stdio: "ignore" },
);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitJson() {
  for (let i = 0; i < 80; i += 1) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) return;
    } catch {}
    await sleep(250);
  }
  throw new Error("Chrome did not start");
}
await waitJson();
const target = await (
  await fetch(`http://127.0.0.1:${PORT}/json/new?about%3Ablank`, { method: "PUT" })
).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", reject, { once: true });
});
let id = 0;
const pending = new Map();
const errors = [];
ws.addEventListener("message", (message) => {
  const data = JSON.parse(message.data);
  if (data.id && pending.has(data.id)) {
    const { resolve, reject } = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) reject(new Error(JSON.stringify(data.error)));
    else resolve(data.result);
    return;
  }
  if (data.method === "Runtime.exceptionThrown") errors.push(data.params.exceptionDetails.text);
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const callId = ++id;
    pending.set(callId, { resolve, reject });
    ws.send(JSON.stringify({ id: callId, method, params }));
  });
const evaluate = async (expression) =>
  (
    await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
  ).result.value;

async function waitFor(expression, timeout = 45000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await evaluate(expression).catch(() => false);
    if (value) return value;
    await sleep(200);
  }
  throw new Error(`timeout: ${expression}`);
}
async function goto(url) {
  const pathname = new URL(url).pathname;
  await send("Page.navigate", { url });
  await waitFor(`location.pathname === ${JSON.stringify(pathname)}`);
  await waitFor(`document.readyState === "complete"`);
  await sleep(600);
}
async function gotoRedirect(url, expected) {
  await send("Page.navigate", { url });
  await waitFor(`location.pathname === ${JSON.stringify(expected)}`);
  await waitFor(`document.readyState === "complete"`);
  await sleep(600);
}
async function login(email, password) {
  await send("Network.clearBrowserCookies");
  await goto(`${BASE}/login`);
  await evaluate(`(() => {
    document.querySelector('input[name="email"]').value = ${JSON.stringify(email)};
    document.querySelector('input[name="password"]').value = ${JSON.stringify(password)};
    document.querySelector('form').requestSubmit();
    return true;
  })()`);
  await waitFor(`location.pathname !== "/login"`);
  await sleep(700);
}

const OUT = path.join("docs", "screenshots", "next-step");
fs.mkdirSync(OUT, { recursive: true });
// Full-page screenshots at 1440 and 390 (phone), saved as <name>-1440.png / <name>-390.png.
async function shot(name) {
  for (const [width, height, mobile] of [[1440, 900, false], [390, 844, true]]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    await sleep(400);
    const full = await evaluate("Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)");
    await send("Emulation.setDeviceMetricsOverride", { width, height: full, deviceScaleFactor: 1, mobile });
    await sleep(300);
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT, name + "-" + width + ".png"), Buffer.from(data, "base64"));
  }
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
}
const clickText = (text, selector = "button") => evaluate(`(() => {
  const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => item.innerText.includes(${JSON.stringify(text)}));
  if (!el) throw new Error("missing " + ${JSON.stringify(text)});
  el.click();
  return true;
})()`);

const SHOT_ROOM = "VOICE검증실";
const staff = (
  await db.query(
    `SELECT s.id FROM staff s JOIN users u ON u.id = s.user_id WHERE s.tenant_id=$1 AND u.email='therapist@khcenter.test'`,
    [TENANT],
  )
).rows[0];
// A child assigned to this therapist, so the therapist account can open the note page.
const client = (await db.query("SELECT id FROM clients WHERE tenant_id=$1 AND primary_staff_id=$2 LIMIT 1", [TENANT, staff?.id])).rows[0];
assert.ok(client && staff, "seed child and therapist exist");
const appt = (
  await db.query(
    `INSERT INTO appointments (tenant_id, client_id, staff_id, room, start_at, end_at, kind, status)
     VALUES ($1,$2,$3,$4, now() - interval '3 hours', now() - interval '2 hours 20 minutes', 'single', 'done')
     RETURNING id`,
    [TENANT, client.id, staff.id, SHOT_ROOM],
  )
).rows[0];
const cleanup = async () => {
  const assets = (await db.query("SELECT storage_key FROM audio_assets WHERE appointment_id=$1", [appt.id])).rows;
  for (const row of assets) fs.rmSync(path.resolve("storage", "audio", row.storage_key), { force: true });
  await db.query("DELETE FROM appointments WHERE id=$1", [appt.id]); // cascades notes, assets, drafts
};
const count = async (table, where = "") =>
  (await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE appointment_id=$1 ${where}`, [appt.id])).rows[0].n;
const field = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).value`);

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await login("therapist@khcenter.test", "Therapist1234!");
  await goto(`${BASE}/notes/${appt.id}`);

  await waitFor(`!!document.querySelector("section[aria-labelledby=voice-title]")`, 15000).catch(() => undefined);
  const panel = await evaluate("document.querySelector('section[aria-labelledby=voice-title]').innerText");
  if (!panel) await shot("debug");
  if (!panel) throw new Error("no voice panel: " + (await evaluate("location.pathname + " + JSON.stringify(" | ") + " + document.body.innerText.slice(0, 300)")));
  for (const needle of ["초안 · 확정 전", "AI가 쓴 글이 아니고", "민감정보", "브라우저 제공업체 서버", "실제 아동 데이터에는 쓰지 마세요"]) {
    assert.ok(panel.includes(needle), `notice shows: ${needle}`);
  }
  await shot("voice-1-start");
  console.log("ok: notice and three inputs shown");

  // (a) recording with nothing recognised (headless Chrome) -> no made-up text, audio kept, typing fallback.
  await clickText("녹음 시작");
  await waitFor(`[...document.querySelectorAll("button")].some((b) => b.innerText.includes("녹음 끝내기"))`);
  await sleep(2500);
  await shot("voice-2-recording");
  await clickText("녹음 끝내기");
  await waitFor(`document.body.innerText.includes("텍스트로 옮기지 못했어요")`);
  assert.equal(await field("#voice-memo-text"), "", "nothing invented in the input");
  assert.equal(await count("audio_assets", "AND source='recording'"), 1, "recording kept");
  assert.equal(await count("ai_drafts"), 0, "no draft row without real text");
  const kept = (await db.query("SELECT storage_key, sha256, size_bytes FROM audio_assets WHERE appointment_id=$1", [appt.id])).rows[0];
  assert.ok(fs.existsSync(path.resolve("storage", "audio", kept.storage_key)), "audio file stored on local disk");
  assert.ok(kept.size_bytes >= 1000);
  assert.equal(await evaluate(`["goal","activity","child_response","evaluation","next_plan"].every((k) => document.getElementById(k).value === "")`), true, "nothing auto-sorted into the six fields");
  await shot("voice-3-not-converted");
  console.log("ok: recording -> no invented text, audio kept");
  const converted = "직접 적은 회기 메모";
  await evaluate(`(() => { const t = document.getElementById("voice-memo-text"); const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set; setter.call(t, ${JSON.stringify(converted)}); t.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);

  // The therapist moves the raw text into one field by hand, then saves with the existing note rules.
  await evaluate(`(() => { const s = document.getElementById("voice-target"); const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set; setter.call(s, "activity"); s.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
  await clickText("선택한 칸 끝에 붙이기");
  assert.equal(await field("#activity"), converted.trim(), "raw text pasted into the chosen field");
  assert.equal(await field("#goal"), "", "other fields untouched");
  await evaluate(`document.querySelector('button[name="status"][value="draft"]').click()`);
  await waitFor(`location.search.includes("saved=1")`);
  const note = (await db.query("SELECT status, content FROM session_notes WHERE appointment_id=$1", [appt.id])).rows[0];
  assert.equal(note.status, "draft", "saved with the existing draft rule");
  assert.equal(note.content.activity, converted.trim());
  console.log("ok: pasted into activity, saved as draft");

  // (b) upload that cannot be converted -> file kept -> typing fallback with focus on the input.
  await evaluate(`(() => {
    const bytes = new Uint8Array(100);
    bytes.set([..."RIFF"].map((c) => c.charCodeAt(0)), 0);
    bytes.set([..."WAVE"].map((c) => c.charCodeAt(0)), 8);
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], "silent.wav", { type: "audio/wav" }));
    const input = document.querySelector('input[type="file"]');
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`);
  await waitFor(`document.body.innerText.includes("텍스트로 옮기지 못했어요")`);
  assert.equal(await evaluate("document.activeElement.id"), "voice-memo-text", "focus moves to the typing box");
  assert.ok((await evaluate("document.querySelector('[role=alert]').innerText")).includes("파일은 보관했어요"));
  assert.equal(await count("audio_assets", "AND source='upload'"), 1, "upload kept despite failed conversion");
  assert.equal(await count("ai_drafts"), 0, "no draft row for a failed conversion");
  await shot("voice-4-fallback");
  await evaluate(`(() => { const t = document.getElementById("voice-memo-text"); const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set; setter.call(t, "직접 적은 메모: 눈맞춤 3회"); t.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  await clickText("원문 보관하기");
  await waitFor(`document.body.innerText.includes("원문 메모를 보관했어요")`);
  assert.equal(await count("ai_drafts", "AND model='manual'"), 1, "typed memo kept");
  await shot("voice-5-saved");
  console.log("ok: failed conversion -> typing fallback, file and typed memo kept");

  // Permission denied and unsupported formats never dead-end.
  await evaluate(`navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("denied", "NotAllowedError"))`);
  await clickText("녹음 시작");
  await waitFor(`document.body.innerText.includes("마이크를 쓸 수 없어요")`);
  assert.equal(await evaluate("document.activeElement.id"), "voice-memo-text");
  console.log("ok: mic permission denied -> typing fallback");

  await evaluate(`(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["not audio"], "memo.txt", { type: "text/plain" }));
    const input = document.querySelector('input[type="file"]');
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`);
  await waitFor(`document.body.innerText.includes("오디오 파일(webm")`);
  assert.equal(await count("audio_assets"), 2, "rejected file is not stored");
  const oversize = await evaluate(`(async () => {
    const body = new FormData();
    body.set("audio", new Blob([new Uint8Array(11 * 1024 * 1024)], { type: "audio/webm" }), "big");
    body.set("transcript", "x"); body.set("model", "manual");
    try { return (await fetch("/api/notes/${appt.id}/memo", { method: "POST", body })).status; } catch { return -1; }
  })()`);
  // -1: the server dropped the connection while the oversized body was still uploading.
  assert.ok([-1, 400, 413].includes(oversize), `oversize rejected (${oversize})`);
  assert.equal(await count("audio_assets"), 2);
  console.log("ok: wrong type and oversize rejected");

  // 390px one-hand check: no sideways scroll, big tap targets, 16px+ text in the panel.
  const metrics = await evaluate(`(() => {
    const panel = document.querySelector("section[aria-labelledby=voice-title]");
    const targets = [...panel.querySelectorAll("button, select, textarea, label:has(input[type=file])")];
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      small: targets.filter((el) => el.getBoundingClientRect().height < 44).map((el) => el.innerText || el.id),
      tiny: [...panel.querySelectorAll("p, label, button, h2, h3, textarea, select, li")].filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16).map((el) => el.innerText.slice(0, 20)),
      unlabeled: [...panel.querySelectorAll("button, select, textarea, input")].filter((el) => !(el.innerText || el.labels?.length || el.getAttribute("aria-label"))).length,
    };
  })()`);
  assert.equal(metrics.overflow, 0, "no horizontal scroll at 390px");
  assert.deepEqual(metrics.small, [], "tap targets >= 44px");
  assert.deepEqual(metrics.tiny, [], "text >= 16px");
  assert.equal(metrics.unlabeled, 0, "controls are labelled");
  console.log("ok: 390px layout, tap targets, font sizes, labels");

  // Guardians cannot reach the API or the page.
  await login("guardian@khcenter.test", "Guardian1234!");
  const guardianStatus = await evaluate(`(async () => {
    const body = new FormData(); body.set("transcript", "x"); body.set("model", "manual");
    return (await fetch("/api/notes/${appt.id}/memo", { method: "POST", body })).status;
  })()`);
  assert.equal(guardianStatus, 403, "guardian blocked from the memo API");
  await gotoRedirect(`${BASE}/notes/${appt.id}`, "/");
  console.log("ok: guardian blocked");

  if (errors.length > 0) {
    console.error("browser errors:", errors);
    process.exitCode = 1;
  }
} finally {
  ws.close();
  chrome.kill();
  await cleanup();
  await db.end();
}
