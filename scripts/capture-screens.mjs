import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import pg from "pg";
import { ADMIN_URL, APP_DB, loadEnv } from "./env.mjs";

loadEnv();

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const SET = process.argv[2] ?? "before";
const ONLY = process.argv[3] ?? null;
const WIDTH_ONLY = process.argv[4] ?? null;
const OUT = path.join(
  "docs",
  "screenshots",
  SET === "month-after" ? "after-schedule" : SET,
);
const MONTH_ONLY = SET === "before-month" || SET === "month-after";
const PORT = 9223;
const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];

const chromePath = CHROME_CANDIDATES.find((candidate) => fs.existsSync(candidate));
if (!chromePath) throw new Error("Chrome or Edge not found");
fs.mkdirSync(OUT, { recursive: true });

const adminUrl = new URL(ADMIN_URL);
adminUrl.pathname = `/${APP_DB}`;
const db = new pg.Client({ connectionString: adminUrl.toString() });
await db.connect();

const tenantId = "11111111-1111-4111-8111-111111111111";
const noteToConfirm = (
  await db.query(
    `SELECT n.appointment_id
     FROM session_notes n
     JOIN appointments a ON a.id = n.appointment_id
     JOIN clients c ON c.id = a.client_id
     WHERE c.tenant_id = $1 AND c.name = '이지우' AND n.status = 'approved'
     ORDER BY a.start_at DESC LIMIT 1`,
    [tenantId],
  )
).rows[0]?.appointment_id;
const noteToWrite = (
  await db.query(
    `SELECT a.id
     FROM appointments a
     JOIN clients c ON c.id = a.client_id
     WHERE c.tenant_id = $1 AND a.status = 'done'
       AND NOT EXISTS (SELECT 1 FROM session_notes n WHERE n.appointment_id = a.id)
     ORDER BY a.start_at DESC LIMIT 1`,
    [tenantId],
  )
).rows[0]?.id;
const seriesAppointment =
  SET === "before"
    ? null
    : (
        await db.query(
          `SELECT id FROM appointments
           WHERE tenant_id = $1 AND kind = 'regular' AND series_id IS NOT NULL
           ORDER BY start_at LIMIT 1`,
          [tenantId],
        )
      ).rows[0]?.id;
const failedAppointment =
  SET === "before"
    ? null
    : (
        await db.query(
          `SELECT id FROM appointments
           WHERE tenant_id = $1 AND status IN ('no_show', 'canceled')
           ORDER BY start_at DESC LIMIT 1`,
          [tenantId],
        )
      ).rows[0]?.id;
const editClientId =
  SET === "redesign"
    ? (
        (
          await db.query(
            `SELECT id FROM clients WHERE tenant_id = $1 AND name = '김하늘' LIMIT 1`,
            [tenantId],
          )
        ).rows[0] ??
        (
          await db.query(
            `SELECT id FROM clients WHERE tenant_id = $1 ORDER BY name LIMIT 1`,
            [tenantId],
          )
        ).rows[0]
      )?.id
    : null;
await db.end();

if (!noteToConfirm || !noteToWrite) {
  throw new Error("seeded note fixtures not found; run npm run db:seed first");
}
if (SET === "redesign" && !editClientId) {
  throw new Error("seeded client fixture not found; run npm run db:seed first");
}

const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "khcenter-shots-"));
const chrome = spawn(
  chromePath,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
    "--hide-scrollbars",
    "about:blank",
  ],
  { stdio: "ignore" },
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForJson() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (response.ok) return;
    } catch {
      // Chrome is still starting.
    }
    await sleep(250);
  }
  throw new Error("Chrome DevTools endpoint did not start");
}

await waitForJson();

const target = await (
  await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent("about:blank")}`, {
    method: "PUT",
  })
).json();

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", reject, { once: true });
});

let nextId = 0;
const pending = new Map();
const browserErrors = [];

ws.addEventListener("message", (message) => {
  const data = JSON.parse(message.data);
  if (data.id && pending.has(data.id)) {
    const { resolve, reject } = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) reject(new Error(JSON.stringify(data.error)));
    else resolve(data.result);
    return;
  }
  if (data.method === "Runtime.exceptionThrown") {
    browserErrors.push(data.params.exceptionDetails.text);
  }
  if (data.method === "Log.entryAdded" && data.params.entry.level === "error") {
    browserErrors.push(`${data.params.entry.text} ${data.params.entry.url ?? ""}`.trim());
  }
  if (data.method === "Network.responseReceived" && data.params.response.status >= 400) {
    browserErrors.push(`HTTP ${data.params.response.status} ${data.params.response.url}`);
  }
});

function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  return result.result.value;
}

async function waitFor(expression, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await evaluate(expression).catch(() => false);
    if (value) return value;
    await sleep(250);
  }
  throw new Error(`Timeout waiting for: ${expression}`);
}

async function goto(url) {
  const pathname = new URL(url).pathname;
  await send("Page.navigate", { url });
  await waitFor(`location.pathname === ${JSON.stringify(pathname)}`);
  await waitFor(`document.readyState === "complete"`);
  await evaluate("document.fonts.ready.then(() => true)").catch(() => {});
  await sleep(900);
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
  await waitFor(`document.readyState === "complete"`);
  await sleep(800);
}

async function setViewport(width, height) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
  await sleep(300);
}

async function capture(name, url) {
  await goto(url);
  await evaluate(`(() => {
    const nav = document.querySelector("[data-bottom-nav]");
    if (nav) {
      nav.style.position = "static";
      if (nav.parentElement) nav.parentElement.style.paddingBottom = "0";
    }
    return true;
  })()`).catch(() => {});
  await sleep(200);
  const metrics = await send("Page.getLayoutMetrics");
  const size = metrics.cssContentSize ?? metrics.contentSize;
  const { data } = await send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 },
  });
  const file = path.join(OUT, `${name}.png`);
  fs.writeFileSync(file, Buffer.from(data, "base64"));
  console.log(`screenshot: ${file} (${Math.ceil(size.width)}x${Math.ceil(size.height)})`);
}

const targets = [];
function add(name, url) {
  targets.push({ name, url });
}

if (MONTH_ONLY) {
  add("02-schedule-month", `${BASE}/schedule?view=month`);
} else if (SET === "before") {
  add("01-login", `${BASE}/login`);
  add("02-owner-dashboard", `${BASE}/`);
  add("04-owner-clients", `${BASE}/clients`);
  add("05-owner-client-new", `${BASE}/clients/new`);
  add("06-owner-schedule", `${BASE}/schedule`);
  add("07-owner-note-write", `${BASE}/notes/${noteToWrite}`);
  add("08-owner-note-confirm", `${BASE}/notes/${noteToConfirm}`);
} else if (SET === "pickle") {
  add("01-schedule-week", `${BASE}/schedule?view=week`);
  add("02-schedule-month", `${BASE}/schedule?view=month`);
  add("03-note-write", `${BASE}/notes/${noteToWrite}`);
  add("04-note-confirm", `${BASE}/notes/${noteToConfirm}`);
} else if (SET === "redesign") {
  add("01-login", `${BASE}/login`);
  add("02-owner-dashboard", `${BASE}/`);
  add("03-therapist-dashboard", `${BASE}/`);
  add("04-clients", `${BASE}/clients`);
  add("05-client-new", `${BASE}/clients/new`);
  add("06-client-edit", `${BASE}/clients/${editClientId}/edit`);
  add("07-schedule-week", `${BASE}/schedule?view=week`);
  add("08-schedule-month", `${BASE}/schedule?view=month`);
  add("09-note-write", `${BASE}/notes/${noteToWrite}`);
  add("10-note-confirm", `${BASE}/notes/${noteToConfirm}`);
  add("11-state-empty", `${BASE}/clients?q=${encodeURIComponent("없는이름")}`);
  add("12-state-error", `${BASE}/schedule?view=week&error=notfound`);
  add("13-state-saved", `${BASE}/schedule?view=week&saved=updated`);
} else {
  add("01-schedule-week", `${BASE}/schedule?view=week`);
  add("02-schedule-month", `${BASE}/schedule?view=month`);
  add("03-schedule-edit", `${BASE}/schedule/${seriesAppointment ?? noteToConfirm}/edit`);
  add(
    "04-schedule-makeup",
    `${BASE}/schedule/makeup?from=${failedAppointment ?? noteToConfirm}`,
  );
  add("05-note-write", `${BASE}/notes/${noteToWrite}`);
  add("06-note-confirm", `${BASE}/notes/${noteToConfirm}`);
}

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Network.enable");

  const selectedTargets = ONLY && ONLY !== "all"
    ? targets.filter((target) => target.name.includes(ONLY))
    : targets;
  if (selectedTargets.length === 0) throw new Error(`no capture target matches ${ONLY}`);

  for (const target of selectedTargets) {
    if (target.name === "01-login") {
      for (const [width, height, label] of [
        [1440, 900, "1440"],
        [390, 844, "390"],
      ]) {
        if (WIDTH_ONLY && label !== WIDTH_ONLY) continue;
        await send("Network.clearBrowserCookies");
        await setViewport(width, height);
        await capture(`${target.name}-${label}`, target.url);
      }
      continue;
    }
    if (target.name === "02-owner-dashboard") {
      for (const [width, height, label] of [
        [1440, 900, "1440"],
        [390, 844, "390"],
      ]) {
        if (WIDTH_ONLY && label !== WIDTH_ONLY) continue;
        await login("owner@khcenter.test", "Owner1234!");
        await setViewport(width, height);
        await capture(`${target.name}-${label}`, target.url);
      }
      continue;
    }
    for (const [width, height, label] of [
      [1440, 900, "1440"],
      [390, 844, "390"],
    ]) {
      if (WIDTH_ONLY && label !== WIDTH_ONLY) continue;
      const [email, password] =
        target.name === "03-therapist-dashboard"
          ? ["therapist@khcenter.test", "Therapist1234!"]
          : ["owner@khcenter.test", "Owner1234!"];
      await login(email, password);
      await setViewport(width, height);
      await capture(`${target.name}-${label}`, target.url);
    }
  }

  if (SET === "before") {
    for (const [width, height, label] of [
      [1440, 900, "1440"],
      [390, 844, "390"],
    ]) {
      await login("therapist@khcenter.test", "Therapist1234!");
      await setViewport(width, height);
      await capture(`03-therapist-dashboard-${label}`, `${BASE}/`);
    }
  }

  if (browserErrors.length > 0) {
    console.error("browser errors:", browserErrors);
    process.exitCode = 1;
  }
  console.log(`done: ${OUT} (${selectedTargets.length} screens x 2 widths)`);
} finally {
  ws.close();
  chrome.kill();
  await sleep(1200);
  try {
    fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch {
    // Chrome may still hold the temp profile briefly.
  }
}
