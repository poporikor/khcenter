import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import pg from "pg";
import { ADMIN_URL, APP_DB, loadEnv } from "./env.mjs";

loadEnv();
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const PORT = Number(process.env.CDP_PORT ?? 9226);
const CHROME = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].find((candidate) => fs.existsSync(candidate));
const TENANT = "11111111-1111-4111-8111-111111111111";
const OUT = path.join("docs", "screenshots", "stage5");
fs.mkdirSync(OUT, { recursive: true });

const adminUrl = new URL(ADMIN_URL);
adminUrl.pathname = `/${APP_DB}`;
const db = new pg.Client({ connectionString: adminUrl.toString() });
await db.connect();
const client = (
  await db.query("SELECT id FROM clients WHERE tenant_id=$1 AND name='김하늘'", [TENANT])
).rows[0];
assert.ok(client?.id, "seeded client missing");

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "khcenter-stage5-"));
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

async function waitFor(expression, timeout = 30000) {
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

async function capture(name, url, width, height, viewportOnly) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
  await goto(url);
  if (!viewportOnly) {
    const full = await evaluate(
      "Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)",
    );
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height: full,
      deviceScaleFactor: 1,
      mobile: width < 600,
    });
    await sleep(300);
  }
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  const file = path.join(OUT, `${name}-${width}.png`);
  fs.writeFileSync(file, Buffer.from(data, "base64"));
  console.log(`screenshot: ${file}`);
}

async function shotBoth(name, url, { mobileViewport = false } = {}) {
  await capture(name, url, 1440, 900, false);
  await capture(name, url, 390, 844, mobileViewport);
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

  await login("owner@khcenter.test", "Owner1234!");

  const title = await evaluate("document.title");
  assert.match(title, /바우처로그/, "page title carries the app name");
  const headerText = await evaluate(`document.querySelector("header")?.innerText ?? ""`);
  assert.match(headerText, /바우처로그/, "header carries the app name");
  assert.match(headerText, /VoucherLog/i, "header carries the Latin name");
  assert.equal(
    await evaluate(`document.querySelector("header img")?.alt`),
    "경희언어심리지원센터",
    "tenant name stays in the header brand",
  );
  const manifest = await (await fetch(`${BASE}/manifest.webmanifest`)).json();
  assert.match(manifest.name, /바우처로그/, "manifest name carries the app name");
  console.log("ok: app name and tenant name render in title/header/manifest");

  await goto(`${BASE}/services`);
  const servicesText = await evaluate("document.body.innerText");
  for (const label of ["발달재활", "영유아발달지원", "교육청", "아동·청소년", "일반 자비", "학교지원"]) {
    assert.ok(servicesText.includes(label), `service preset ${label} renders`);
  }
  assert.ok(servicesText.includes("새 버전 저장"), "profile version form renders");
  console.log("ok: six service profile presets render");
  await shotBoth("01-service-profiles", `${BASE}/services`);

  await goto(`${BASE}/clients/${client.id}/voucher`);
  const voucherText = await evaluate("document.body.innerText");
  assert.ok(voucherText.includes("가형"), "voucher grade renders");
  assert.ok(voucherText.includes("소멸 임박"), "expiring balance is highlighted");
  console.log("ok: voucher balance and expiring highlight render");
  await shotBoth("02-client-voucher", `${BASE}/clients/${client.id}/voucher`);

  await goto(`${BASE}/payments`);
  const paymentsText = await evaluate("document.body.innerText");
  assert.ok(paymentsText.includes("미수금"), "unpaid summary renders");
  assert.ok(paymentsText.includes("수납 입력"), "payment entry renders");
  console.log("ok: payment entry and unpaid summary render");
  await shotBoth("03-payments", `${BASE}/payments`);

  await goto(BASE);
  const homeText = await evaluate("document.body.innerText");
  assert.ok(homeText.includes("원장 홈"), "owner mobile home renders");
  assert.ok(homeText.includes("오늘 회기 진행"), "today progress renders");
  assert.ok(homeText.includes("잔여 부족"), "low balance children render");
  console.log("ok: owner mobile home renders");
  await shotBoth("04-owner-home", BASE, { mobileViewport: true });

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
