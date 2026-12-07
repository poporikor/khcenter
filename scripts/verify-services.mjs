import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import pg from "pg";
import { ADMIN_URL, APP_DB, loadEnv } from "./env.mjs";

loadEnv();
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const PORT = 9225;
const OUT = path.join("docs", "screenshots", "services");
const CHROME = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Edge\\Application\\msedge.exe",
].find((candidate) => fs.existsSync(candidate));
const TENANT = "11111111-1111-4111-8111-111111111111";
fs.mkdirSync(OUT, { recursive: true });

const adminUrl = new URL(ADMIN_URL);
adminUrl.pathname = `/${APP_DB}`;
const db = new pg.Client({ connectionString: adminUrl.toString() });
await db.connect();
const client = (
  await db.query("SELECT id FROM clients WHERE tenant_id=$1 AND name='김하늘'", [TENANT])
).rows[0];
const serviceTypes = (
  await db.query("SELECT id, code, name FROM service_types WHERE tenant_id=$1 ORDER BY sort_order", [
    TENANT,
  ])
).rows;
const byCode = Object.fromEntries(serviceTypes.map((row) => [row.code, row]));
assert.ok(client?.id, "seeded client missing");
assert.ok(byCode.edu_office?.id, "seeded edu_office type missing");

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "khcenter-services-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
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

async function waitFor(expression, timeout = 20000) {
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
  await sleep(700);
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
async function setViewport(width, height) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
  await sleep(250);
}
async function capture(name) {
  const metrics = await send("Page.getLayoutMetrics");
  const size = metrics.cssContentSize ?? metrics.contentSize;
  const { data } = await send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 },
  });
  fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(data, "base64"));
  console.log(`screenshot: ${path.join(OUT, `${name}.png`)}`);
}
async function shotBoth(name) {
  const url = `${BASE}/clients/${client.id}/edit`;
  for (const [width, height, label] of [
    [1440, 900, "1440"],
    [390, 844, "390"],
  ]) {
    await setViewport(width, height);
    await goto(url);
    await capture(`${name}-${label}`);
  }
}

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Network.enable");
  // Baseline checks assert the Korean UI; pin the saved locale before app scripts run.
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `try { localStorage.setItem("kh_locale", "ko"); } catch {}`,
  });

  const editUrl = `${BASE}/clients/${client.id}/edit`;
  await login("owner@khcenter.test", "Owner1234!");
  await goto(editUrl);
  const initial = await evaluate("document.body.innerText");
  assert.ok(initial.includes("사업 등록"), "service section renders");
  assert.ok(initial.includes("발달재활"), "active development rehab renders");
  assert.ok(initial.includes("아동·청소년 심리지원"), "pending psychology service renders");
  assert.ok(initial.includes("예외 승인 대기"), "pending exception badge renders");
  assert.equal(
    await evaluate(
      `[...document.querySelectorAll("button")].filter((button) => button.textContent.trim() === "예외 승인").length`,
    ),
    1,
    "owner sees one approval action",
  );
  await shotBoth("01-service-registration-owner");

  await evaluate(`(() => {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent.trim() === "예외 승인");
    if (!button) throw new Error("approve button missing");
    button.form.requestSubmit();
    return true;
  })()`);
  await waitFor(`location.search.includes("saved=service-approved")`);
  await waitFor(`document.querySelector('[role="status"]')?.innerText.includes("승인") ?? false`);
  assert.match(await evaluate(`document.querySelector('[role="status"]')?.innerText ?? ""`), /승인/);
  console.log("ok: owner approved pending exception");

  await goto(editUrl);
  const addForm = `(() => {
    const select = document.querySelector('select[name="service_type_id"]');
    const form = select.closest("form");
    return form;
  })()`;
  await evaluate(`(() => {
    const form = ${addForm};
    const select = form.querySelector('select[name="service_type_id"]');
    const option = [...select.options].find((item) => item.textContent.includes("교육청"));
    if (!option) throw new Error("edu option missing");
    select.value = option.value;
    form.querySelector('select[name="area"]').value = "speech";
    form.requestSubmit();
    return true;
  })()`);
  await waitFor(`document.querySelector('[role="alert"]')?.innerText.includes("함께 등록할 수 없습니다")`);
  console.log("ok: conflicting service blocked without exception");

  await evaluate(`(() => {
    const form = ${addForm};
    const select = form.querySelector('select[name="service_type_id"]');
    const option = [...select.options].find((item) => item.textContent.includes("교육청"));
    if (!option) throw new Error("edu option missing");
    select.value = option.value;
    form.querySelector('select[name="area"]').value = "speech";
    form.querySelector('textarea[name="exception_reason"]').value = "보호자 병행 요청";
    form.querySelector('textarea[name="exception_evidence"]').value = "보호자 상담 기록(가짜) 2026-12-04";
    form.requestSubmit();
    return true;
  })()`);
  await waitFor(`location.search.includes("saved=service-pending")`);
  await waitFor(`document.querySelector('[role="status"]')?.innerText.includes("승인 요청") ?? false`);
  assert.match(
    await evaluate(`document.querySelector('[role="status"]')?.innerText ?? ""`),
    /승인 요청/,
  );
  console.log("ok: exception request saved as pending");

  await shotBoth("02-service-exception-states");

  await login("manager@khcenter.test", "Manager1234!");
  await goto(editUrl);
  assert.ok(
    (await evaluate("document.body.innerText")).includes("원장 승인을 기다리고 있습니다."),
    "manager sees pending notice",
  );
  assert.equal(
    await evaluate(
      `[...document.querySelectorAll("button")].filter((button) => ["예외 승인", "거절"].includes(button.textContent.trim())).length`,
    ),
    0,
    "manager sees no approval buttons",
  );
  console.log("ok: manager cannot see approval controls");

  await login("owner@khcenter.test", "Owner1234!");
  await goto(editUrl);
  await evaluate(`(() => {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent.trim() === "거절");
    if (!button) throw new Error("reject button missing");
    button.form.requestSubmit();
    return true;
  })()`);
  await waitFor(`location.search.includes("saved=service-rejected")`);
  await waitFor(`document.body.innerText.includes("거절됨")`);
  const rejected = await evaluate("document.body.innerText");
  assert.ok(rejected.includes("거절됨"), "rejected status renders");
  console.log("ok: owner rejected pending exception");

  if (errors.length > 0) {
    console.error("browser errors:", errors);
    process.exitCode = 1;
  }
} finally {
  ws.close();
  chrome.kill();
  await db.end();
  await sleep(1000);
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch {}
}
