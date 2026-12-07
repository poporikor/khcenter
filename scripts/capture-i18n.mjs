import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import pg from "pg";
import { ADMIN_URL, APP_DB, loadEnv } from "./env.mjs";

loadEnv();
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const PORT = Number(process.env.CDP_PORT ?? 9227);
const CHROME = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].find((candidate) => fs.existsSync(candidate));
const TENANT = "11111111-1111-4111-8111-111111111111";
const OUT = path.join("docs", "screenshots", "i18n");
const LOCALES = ["ko", "en", "ja", "vi", "tl"];
const STAGE6_ONLY = process.argv.includes("--stage6");
fs.mkdirSync(OUT, { recursive: true });

const adminUrl = new URL(ADMIN_URL);
adminUrl.pathname = `/${APP_DB}`;
const db = new pg.Client({ connectionString: adminUrl.toString() });
await db.connect();
const client = (
  await db.query("SELECT id FROM clients WHERE tenant_id=$1 AND name='김하늘'", [TENANT])
).rows[0];
assert.ok(client?.id, "seeded client missing");

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "khcenter-i18n-shots-"));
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
  await sleep(800);
}
async function setLocale(locale) {
  await evaluate(
    `(() => {
      localStorage.setItem("kh_locale", ${JSON.stringify(locale)});
      document.documentElement.lang = ${JSON.stringify(locale)};
      document.cookie = "kh_locale=${locale};path=/;max-age=31536000;samesite=lax";
      return true;
    })()`,
  );
}
async function viewport(width, height) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
  await sleep(250);
}
async function capture(name, width) {
  const full = await evaluate(
    "Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)",
  );
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height: Math.max(844, full),
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
  await sleep(300);
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  const file = path.join(OUT, `${name}-${width}.png`);
  fs.writeFileSync(file, Buffer.from(data, "base64"));
  console.log(`screenshot: ${file}`);
  if (width === 390) {
    const overflow = await evaluate("document.documentElement.scrollWidth - window.innerWidth");
    assert.ok(overflow <= 1, `${name} horizontal overflow: ${overflow}px`);
    const switcher = await evaluate(`(() => {
      const el = document.querySelector("select[aria-label]");
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      return { label: el.getAttribute("aria-label"), right: rect.right, height: rect.height };
    })()`);
    assert.ok(switcher?.label, `${name} language switcher is missing an accessible name`);
    assert.ok(switcher.right <= 391, `${name} language switcher overflows: ${switcher.right}px`);
    assert.ok(switcher.height >= 44, `${name} language switcher is under 44px tall`);
  }
}
async function captureAt(name, url, locale) {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    await viewport(width, height);
    await goto(url);
    await setLocale(locale);
    await goto(url);
    assert.equal(await evaluate("document.documentElement.lang"), locale, `${locale} html lang`);
    await capture(`${name}-${locale}`, width);
  }
}
async function login(email, password) {
  await goto(`${BASE}/login`);
  await evaluate(`(() => {
    document.querySelector('input[name="email"]').value = ${JSON.stringify(email)};
    document.querySelector('input[name="password"]').value = ${JSON.stringify(password)};
    document.querySelector('form').requestSubmit();
    return true;
  })()`);
  await waitFor(`location.pathname !== "/login"`);
  await goto(BASE);
}

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Network.enable");

  // Logged-out login screen in every locale.
  if (!STAGE6_ONLY) {
    for (const locale of LOCALES) {
      await viewport(1440, 900);
      await goto(`${BASE}/login`);
      await setLocale(locale);
      await captureAt("login", `${BASE}/login`, locale);
    }
  }

  await login("owner@khcenter.test", "Owner1234!");

  if (!STAGE6_ONLY) {
    const consentUrl = `${BASE}/consent/${client.id}/privacy`;
    for (const locale of LOCALES) {
      await captureAt("consent", consentUrl, locale);
      await captureAt("app-home", BASE, locale);
    }
  }

  // Stage 6 screens translated in this pass: representative set in English and Vietnamese.
  for (const locale of ["en", "vi"]) {
    for (const [name, pageUrl] of [
      ["clients", `${BASE}/clients`],
      ["schedule", `${BASE}/schedule`],
      ["notes", `${BASE}/notes`],
      ["payments", `${BASE}/payments`],
      ["services", `${BASE}/services`],
    ]) {
      await captureAt(name, pageUrl, locale);
    }
  }

  // The switcher must repaint server-rendered text without a manual reload.
  if (!STAGE6_ONLY) {
  await viewport(1440, 900);
  await goto(BASE);
  await setLocale("vi");
  await goto(BASE);
  await evaluate(`(() => {
    const select = document.querySelector("header select");
    if (!select) throw new Error("header language switcher missing");
    select.focus();
    return true;
  })()`);
  // A trusted key event behaves like a real keyboard user; from vi, ArrowDown picks tl.
  for (const type of ["keyDown", "keyUp"]) {
    await send("Input.dispatchKeyEvent", {
      type,
      key: "ArrowDown",
      code: "ArrowDown",
      windowsVirtualKeyCode: 40,
      nativeVirtualKeyCode: 40,
    });
  }
  await waitFor(
    `document.documentElement.lang === "tl" && [...document.querySelectorAll("h1")].some((h) => h.innerText.includes("Mga gawain ngayon"))`,
  );
  console.log("ok: in-page language switch refreshes server text without reload");
  }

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
