import { randomUUID } from "node:crypto";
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


// Seeds one approved and one draft note, captures the printable sheet, removes the rows.
const ROOM = "SHOT서식실";
const staff = (await db.query("SELECT s.id, s.user_id FROM staff s JOIN users u ON u.id=s.user_id WHERE s.tenant_id=$1 AND u.email='therapist@khcenter.test'", [TENANT])).rows[0];
const client = (await db.query("SELECT id FROM clients WHERE tenant_id=$1 AND primary_staff_id=$2 LIMIT 1", [TENANT, staff.id])).rows[0];
const make = async (days, status, content) => {
  const appt = (await db.query(
    `INSERT INTO appointments (tenant_id, client_id, staff_id, room, start_at, end_at, kind, status)
     VALUES ($1,$2,$3,$4, now() - ($5 || ' days')::interval, now() - ($5 || ' days')::interval + interval '40 minutes', 'single', 'done') RETURNING id`,
    [TENANT, client.id, staff.id, ROOM, String(days)])).rows[0].id;
  await db.query(
    `INSERT INTO session_notes (tenant_id, appointment_id, content, status, approved_at, created_by, updated_by) VALUES ($1,$2,$3,$4,$5,$6,$6)`,
    [TENANT, appt, JSON.stringify(content), status, status === "approved" ? new Date() : null, staff.user_id]);
  return appt;
};
const body = { domain: "speech", domain_memo: "", goal: "ㅅ 소리를 단어 첫소리에서 정확히 내기", activity: "그림 카드 20장으로 따라 말하기, 거울 보며 혀 위치 연습", child_response: "처음 5장은 도움이 필요했고 이후 스스로 따라 말함", evaluation: "단어 수준 정확도 약 70%", next_plan: "문장 수준으로 확장" };
const approved = await make(400, "approved", body);
const draft = await make(401, "draft", body);
try {
  await send("Page.enable"); await send("Runtime.enable");
  await login("therapist@khcenter.test", "Therapist1234!");
  await goto(BASE + "/notes/" + approved);
  await waitFor("document.body.innerText.includes('인쇄용 서식 보기')");
  await goto(BASE + "/notes/" + approved + "/print");
  await waitFor("document.body.innerText.includes('서명')");
  await shot("sheet-1-approved");
  // Print media: app chrome and toolbar must disappear, the sheet must stay.
  await send("Emulation.setEmulatedMedia", { media: "print" });
  const printed = await evaluate("({ header: getComputedStyle(document.querySelector('header')).display, button: [...document.querySelectorAll('button')].some(b => b.offsetParent), sheet: !!document.querySelector('article').offsetParent })");
  if (printed.header !== "none" || printed.button || !printed.sheet) throw new Error("print media: " + JSON.stringify(printed));
  await shot("sheet-2-print-media");
  await send("Emulation.setEmulatedMedia", { media: "" });
  await goto(BASE + "/notes/" + draft + "/print");
  await waitFor("document.body.innerText.includes('승인된 일지만')");
  await shot("sheet-3-draft-blocked");
  await login("guardian@khcenter.test", "Guardian1234!");
  await goto(BASE + "/notes/" + approved + "/print").catch(() => {});
  if ((await evaluate("location.pathname")) === "/notes/" + approved + "/print") throw new Error("guardian reached the sheet");
  if (errors.length) throw new Error("page errors: " + errors.join("; "));
  console.log("ok: note sheet");
} finally {
  ws.close(); chrome.kill();
  await db.query("DELETE FROM session_notes WHERE appointment_id = ANY($1)", [[approved, draft]]);
  await db.query("DELETE FROM appointments WHERE room=$1", [ROOM]);
  await db.end();
}
