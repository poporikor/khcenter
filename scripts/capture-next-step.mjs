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


// Seeds throwaway rows, captures the schedule screens for the next-step report, removes the rows.
const ROOM = "SHOT검증실";
const staff = (await db.query("SELECT s.id FROM staff s JOIN users u ON u.id=s.user_id WHERE s.tenant_id=$1 AND u.email='therapist@khcenter.test'", [TENANT])).rows[0];
const client = (await db.query("SELECT id FROM clients WHERE tenant_id=$1 AND primary_staff_id=$2 LIMIT 1", [TENANT, staff.id])).rows[0];
const series = randomUUID();
const ids = [];
for (const [i, status] of [[0, "scheduled"], [1, "done"], [2, "scheduled"]]) {
  ids.push((await db.query(
    `INSERT INTO appointments (tenant_id, client_id, staff_id, room, start_at, end_at, kind, status, series_id)
     VALUES ($1,$2,$3,$4, now() + ($5 || ' days')::interval, now() + ($5 || ' days')::interval + interval '40 minutes', 'regular', $6, $7) RETURNING id`,
    [TENANT, client.id, staff.id, ROOM, String(30 + i * 7), status, series])).rows[0].id);
}
const missed = (await db.query(
  `INSERT INTO appointments (tenant_id, client_id, staff_id, room, start_at, end_at, kind, status)
   VALUES ($1,$2,$3,$4, now() - interval '5 days', now() - interval '5 days' + interval '40 minutes', 'single', 'no_show') RETURNING id`,
  [TENANT, client.id, staff.id, ROOM])).rows[0].id;
try {
  await send("Page.enable"); await send("Runtime.enable");
  await login("owner@khcenter.test", "Owner1234!");
  await goto(BASE + "/schedule/" + ids[0] + "/edit");
  await waitFor("!!document.querySelector('input[name=scope][value=future]')");
  await evaluate("document.querySelector('input[name=scope][value=future]').click()");
  await waitFor("document.body.innerText.includes('예정 2회가 바뀌고')");
  await shot("schedule-scope-select");
  await goto(BASE + "/schedule/makeup?from=" + missed);
  await shot("schedule-makeup");
  console.log("ok: schedule screenshots");
} finally {
  ws.close(); chrome.kill();
  await db.query("DELETE FROM appointments WHERE room=$1", [ROOM]);
  await db.end();
}
