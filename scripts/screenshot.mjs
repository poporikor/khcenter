import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const PORT = 9222;
const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];

const chromePath = CHROME_CANDIDATES.find((candidate) => fs.existsSync(candidate));
if (!chromePath) throw new Error("Chrome or Edge not found");

const outDir = path.join("docs", "screenshots");
fs.mkdirSync(outDir, { recursive: true });
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "khcenter-chrome-"));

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
    "--window-size=1440,900",
    "about:blank",
  ],
  { stdio: "ignore" },
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForJson() {
  for (let i = 0; i < 60; i += 1) {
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
  if (data.method === "Runtime.consoleAPICalled" && data.params.type === "error") {
    browserErrors.push(data.params.args.map((arg) => arg.value ?? arg.description).join(" "));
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

async function waitFor(expression, timeoutMs = 15000) {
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
  for (let i = 0; i < 80; i += 1) {
    const ready = await evaluate("document.readyState").catch(() => null);
    if (ready === "complete") break;
    await sleep(200);
  }
  await sleep(800);
}

async function gotoRedirect(url, expectedPathname) {
  await send("Page.navigate", { url });
  await waitFor(`location.pathname === ${JSON.stringify(expectedPathname)}`);
  await waitFor(`document.readyState === "complete"`);
  await sleep(500);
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
  await waitFor(`document.readyState === "complete"`);
  await sleep(800);
}

async function shot(name) {
  const { data } = await send("Page.captureScreenshot", { format: "png", fromSurface: true });
  const file = path.join(outDir, `${name}.png`);
  fs.writeFileSync(file, Buffer.from(data, "base64"));
  console.log(`screenshot: ${file}`);
}

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Network.enable");

  await goto(`${BASE}/login`);
  await shot("00-login");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await goto(`${BASE}/login`);
  await shot("00b-login-mobile");
  await send("Emulation.clearDeviceMetricsOverride");
  await login("owner@khcenter.test", "Owner1234!");
  const heading = await evaluate("document.querySelector('h1')?.textContent");
  if (heading !== "오늘 할 일") {
    console.error("debug url:", await evaluate("location.href"));
    console.error("debug body:", (await evaluate("document.body.innerText")).slice(0, 800));
    throw new Error(`unexpected dashboard heading: ${heading}`);
  }
  await shot("01-owner-dashboard-desktop");

  await goto(`${BASE}/clients`);
  const clientNames = await evaluate(
    "[...document.querySelectorAll('table a, ul a')].map((a) => a.textContent).filter(Boolean)",
  );
  if (!clientNames.includes("김하늘")) {
    console.error("debug clients body:", (await evaluate("document.body.innerText")).slice(0, 1200));
    throw new Error(`client list missing 김하늘: ${clientNames}`);
  }
  await shot("02-owner-clients");

  const runId = String(Date.now());
  const childName = `검증아동${runId}`;
  const updatedName = `${childName}수정`;
  const guardianName = `검증보호자${runId}`;
  const guardianPhone = "010-9999-8877";

  await goto(`${BASE}/clients/new`);
  await evaluate(`(() => {
    const form = document.getElementById("client-form");
    form.querySelector('[name="name"]').value = ${JSON.stringify(childName)};
    form.querySelector('[name="birthDate"]').value = "2020-05-15";
    form.querySelector('[name="gender"]').value = "female";
    form.querySelector('[name="ageGroup"]').value = "child";
    form.querySelector('[name="status"]').value = "active";
    form.querySelector('[name="referral_source"]').value = "검증 경로";
    form.requestSubmit();
    return true;
  })()`);
  await waitFor(`location.pathname.startsWith("/clients/") && location.pathname.endsWith("/edit")`);
  const clientId = (await evaluate("location.pathname")).split("/")[2];
  await waitFor(`document.body.innerText.includes(${JSON.stringify(childName)})`);

  await evaluate(`(() => {
    const form = document.getElementById("client-form");
    form.querySelector('[name="name"]').value = ${JSON.stringify(updatedName)};
    form.querySelector('[name="memo"]').value = "검증 메모";
    form.requestSubmit();
    return true;
  })()`);
  await waitFor(`document.querySelector("h1")?.textContent.includes(${JSON.stringify(updatedName)})`);

  await goto(`${BASE}/guardians/new?clientId=${clientId}`);
  await evaluate(`(() => {
    const form = document.getElementById("guardian-form");
    form.querySelector('[name="name"]').value = ${JSON.stringify(guardianName)};
    form.querySelector('[name="relation"]').value = "mother";
    form.querySelector('[name="phone"]').value = ${JSON.stringify(guardianPhone)};
    form.querySelector('[name="email"]').value = "guardian-check@example.com";
    form.requestSubmit();
    return true;
  })()`);
  await waitFor(`location.pathname === ${JSON.stringify(`/clients/${clientId}/edit`)}`);
  await waitFor(`document.body.innerText.includes(${JSON.stringify(guardianName)})`);

  await evaluate(`(() => {
    const form = document.getElementById("guardian-link-form");
    const select = form.querySelector('[name="guardian_id"]');
    const option = [...select.options].find((item) => item.textContent.includes(${JSON.stringify(guardianName)}));
    if (!option) throw new Error("guardian option missing");
    select.value = option.value;
    form.querySelector('[name="role"]').value = "mother";
    form.querySelector('[name="is_legal_rep"]').checked = true;
    form.querySelector('[name="can_view_report"]').checked = true;
    form.requestSubmit();
    return true;
  })()`);
  await waitFor(
    `document.querySelector("#linked-guardians")?.innerText.includes(${JSON.stringify(guardianName)})`,
  );
  await waitFor(`document.querySelector("#linked-guardians")?.innerText.includes("법정대리인")`);
  await shot("02b-owner-client-edit");
  await evaluate(`document.getElementById("linked-guardians").scrollIntoView({ block: "center" })`);
  await sleep(400);
  await shot("02c-owner-guardian-links");

  await goto(`${BASE}/clients?q=${encodeURIComponent(updatedName)}`);
  await waitFor(`document.body.innerText.includes(${JSON.stringify(updatedName)})`);
  await shot("02d-owner-client-search");

  await goto(`${BASE}/clients?q=${encodeURIComponent(guardianPhone)}`);
  await waitFor(`document.body.innerText.includes(${JSON.stringify(updatedName)})`);

  await goto(`${BASE}/clients?page=2`);
  const pageTwoRows = await evaluate("document.querySelectorAll('table tbody tr').length");
  if (pageTwoRows !== 20) {
    throw new Error(`expected 20 clients on page 2, got ${pageTwoRows}`);
  }

  await goto(`${BASE}/schedule`);
  await shot("03-owner-schedule");

  await goto(`${BASE}/`);
  const noteHref = await evaluate(
    "[...document.querySelectorAll('a[href^=\"/notes/\"]')].at(-1)?.getAttribute('href')",
  );
  if (!noteHref) throw new Error("no note link found");
  await goto(`${BASE}${noteHref}`);
  const noteHeading = await evaluate("document.querySelector('h1')?.textContent");
  const versionBefore = await evaluate(
    "Number(document.body.innerText.match(/현재 v(\\d+)/)?.[1] ?? 0)",
  );
  await shot("04-owner-note");

  const noteFields = {
    domain: "표현언어",
    goal: "두 단어 조합 산출",
    activity: "그림카드 분류",
    child_response: "스스로 3회 시도",
    evaluation: "3회 중 2회 성공",
    next_plan: `'왜?' 질문 넣기 (${runId})`,
  };
  await evaluate(`(() => {
    const form = document.querySelector('form:has(textarea)');
    const values = ${JSON.stringify(noteFields)};
    for (const [key, value] of Object.entries(values)) {
      form.querySelector('textarea[name="' + key + '"]').value = value;
    }
    form.requestSubmit(form.querySelector('button[value="draft"]'));
    return true;
  })()`);
  await waitFor(`location.search.includes("saved=1")`);
  await waitFor(
    `document.body.innerText.includes(${JSON.stringify(`현재 v${versionBefore + 1}`)})`,
  );
  await evaluate(`(() => {
    const form = document.querySelector('form:has(textarea)');
    const nextPlan = form.querySelector('textarea[name="next_plan"]');
    nextPlan.value += " 보호자 상담: 가정에서 같은 카드 사용 안내.";
    form.requestSubmit(form.querySelector('button[value="approved"]'));
    return true;
  })()`);
  await waitFor(
    `document.body.innerText.includes(${JSON.stringify(`현재 v${versionBefore + 2}`)})`,
  );
  await waitFor(
    `document.body.innerText.includes(${JSON.stringify(`v${versionBefore + 1}`)})`,
  );
  await shot("04b-owner-note-history");

  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await goto(`${BASE}/`);
  await shot("05-owner-dashboard-mobile");
  await goto(`${BASE}/clients`);
  await shot("05b-owner-clients-mobile");
  await goto(`${BASE}/clients/new`);
  await shot("05c-owner-client-new-mobile");
  await goto(`${BASE}/schedule`);
  await shot("05d-owner-schedule-mobile");
  await goto(`${BASE}${noteHref}`);
  await shot("05e-owner-note-mobile");
  await send("Emulation.clearDeviceMetricsOverride");

  await send("Network.clearBrowserCookies");
  await login("therapist@khcenter.test", "Therapist1234!");
  await goto(`${BASE}/clients`);
  const therapistText = await evaluate("document.body.innerText");
  if (therapistText.includes("아동 등록")) {
    throw new Error("therapist sees the client create button");
  }
  await shot("08-therapist-clients");
  await gotoRedirect(`${BASE}/clients/new`, "/");
  await gotoRedirect(`${BASE}/clients/${clientId}/edit`, "/");

  await send("Network.clearBrowserCookies");
  await login("guardian@khcenter.test", "Guardian1234!");
  await waitFor(`document.body.innerText.includes("연결된 아동")`);
  await shot("06-guardian-dashboard");
  await goto(`${BASE}/clients`);
  const guardianText = await evaluate("document.body.innerText");
  if (!guardianText.includes("김하늘") || !guardianText.includes("박서준")) {
    throw new Error("guardian does not see linked children");
  }
  if (guardianText.includes("이지우")) {
    throw new Error("guardian sees an unlinked child");
  }
  if (guardianText.includes("아동 등록")) {
    throw new Error("guardian sees the client create button");
  }
  await shot("07-guardian-clients");
  await gotoRedirect(`${BASE}/clients/new`, "/");
  await gotoRedirect(`${BASE}/clients/${clientId}/edit`, "/");

  const manifest = await send("Page.getAppManifest");
  if (manifest.errors?.length) throw new Error(`manifest errors: ${JSON.stringify(manifest.errors)}`);
  const sw = await evaluate("navigator.serviceWorker.getRegistration().then(Boolean)");
  if (!sw) throw new Error("service worker not registered");

  console.log(`browser checks passed (note page: ${noteHeading})`);
  if (browserErrors.length > 0) {
    console.error("browser errors:", browserErrors);
    process.exitCode = 1;
  }
} finally {
  ws.close();
  chrome.kill();
  await sleep(1200);
  try {
    fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch {
    // Chrome may still hold the profile briefly; it is a temp directory.
  }
}
