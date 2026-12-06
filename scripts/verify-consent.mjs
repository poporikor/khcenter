// 동의 화면 브라우저 검증: 서명·철회 흐름, 권한, 접근성, 스크린샷. 시드된 개발 DB와 실행 중인 서버가 필요하다.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import pg from "pg";
import { ADMIN_URL, APP_DB, loadEnv } from "./env.mjs";

loadEnv();
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const PORT = 9226;
const OUT = path.join("docs", "screenshots", "consent");
const TENANT = "11111111-1111-4111-8111-111111111111";
const CHROME = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].find((candidate) => fs.existsSync(candidate));
fs.mkdirSync(OUT, { recursive: true });

const adminUrl = new URL(ADMIN_URL);
adminUrl.pathname = `/${APP_DB}`;
const db = new pg.Client({ connectionString: adminUrl.toString() });
await db.connect();
const clientId = async (name) =>
  (await db.query("SELECT id FROM clients WHERE tenant_id = $1 AND name = $2", [TENANT, name])).rows[0].id;
const child = await clientId("김하늘");
const unlinked = await clientId("이지우");
const startedAt = (await db.query("SELECT now() AS now")).rows[0].now;
const records = async () =>
  (
    await db.query(
      "SELECT * FROM consent_records WHERE client_id = $1 AND signed_at >= $2 ORDER BY signed_at",
      [child, startedAt],
    )
  ).rows;
const setLegalRep = (value) =>
  db.query(
    `UPDATE client_guardians SET is_legal_rep = $1
     WHERE client_id = $2 AND guardian_id IN (SELECT id FROM guardians WHERE tenant_id = $3 AND name = '김보호')`,
    [value, child, TENANT],
  );

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "khcenter-consent-"));
const chrome = spawn(
  CHROME,
  ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "about:blank"],
  { stdio: "ignore" },
);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
for (let i = 0; ; i += 1) {
  try {
    if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break;
  } catch {}
  assert.ok(i < 80, "Chrome did not start");
  await sleep(250);
}
const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about%3Ablank`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", reject, { once: true });
});
let nextId = 0;
const pending = new Map();
const errors = [];
ws.addEventListener("message", (message) => {
  const data = JSON.parse(message.data);
  if (data.id && pending.has(data.id)) {
    const { resolve, reject } = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) reject(new Error(JSON.stringify(data.error)));
    else resolve(data.result);
  } else if (data.method === "Runtime.exceptionThrown") errors.push(data.params.exceptionDetails.text);
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const response = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? expression);
  return response.result.value;
};
async function waitFor(expression, timeout = 45000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await evaluate(expression).catch(() => false)) return;
    await sleep(200);
  }
  throw new Error(`timeout: ${expression}`);
}
async function goto(pathname) {
  await send("Page.navigate", { url: `${BASE}${pathname}` });
  await waitFor(`location.pathname === ${JSON.stringify(pathname)} && document.readyState === "complete"`);
  await sleep(900);
}
async function login(email, password) {
  await send("Network.clearBrowserCookies");
  await goto("/login");
  await evaluate(`(() => {
    document.querySelector('input[name="email"]').value = ${JSON.stringify(email)};
    document.querySelector('input[name="password"]').value = ${JSON.stringify(password)};
    document.querySelector('form').requestSubmit();
  })()`);
  await waitFor(`location.pathname !== "/login"`);
  await sleep(700);
}
async function viewport(width) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height: width < 600 ? 844 : 900,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
  await sleep(300);
}
const bodyText = () => evaluate("document.querySelector('main')?.innerText ?? document.body.innerText");

// 본문 영역: 제목 1개, 라벨, 44px 대상, 16px 본문, 가로 넘침, 대비 4.5:1, keep-all.
const audit = () =>
  evaluate(`(() => {
    const main = document.querySelector("main");
    const visible = (el) => el.getClientRects().length > 0 && el.checkVisibility();
    const name = (el) => el.tagName.toLowerCase() + " " + (el.innerText || el.name || "").slice(0, 30);
    const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const paint = (colors) => {
      canvas.clearRect(0, 0, 1, 1);
      for (const color of ["#fff", ...colors]) { canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); }
      return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const luminance = (rgb) => rgb
      .map((v) => v / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const contrast = (el) => {
      const layers = [];
      for (let node = el; node; node = node.parentElement) layers.unshift(getComputedStyle(node).backgroundColor);
      const [a, b] = [paint(layers), paint([...layers, getComputedStyle(el).color])].map(luminance);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    const texts = [...main.querySelectorAll("*")].filter(
      (el) => el.tagName !== "OPTION" && visible(el) && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()),
    );
    return {
      h1: main.querySelectorAll("h1").length,
      unlabeled: [...main.querySelectorAll("input:not([type=hidden]), select")]
        .filter((el) => !el.labels?.length && !el.getAttribute("aria-label")).map(name),
      smallTargets: [...main.querySelectorAll("a, button, summary, select, input:not([type=hidden]):not([type=checkbox]), label:has(input[type=checkbox])")]
        .filter((el) => visible(el) && el.getBoundingClientRect().height < 43.5).map(name),
      smallBody: [...main.querySelectorAll("p, label, summary, input, select, nav a")]
        .filter((el) => visible(el) && parseFloat(getComputedStyle(el).fontSize) < 16).map(name),
      lowContrast: texts.filter((el) => contrast(el) < 4.5).map((el) => name(el) + " " + contrast(el).toFixed(2)),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      wordBreak: getComputedStyle(document.body).wordBreak,
    };
  })()`);

async function shot(pathname, file) {
  for (const width of [1440, 390]) {
    await viewport(width);
    await goto(pathname);
    await evaluate(`document.querySelector("main details")?.setAttribute("open", "")`);
    assert.deepEqual(
      await audit(),
      { h1: 1, unlabeled: [], smallTargets: [], smallBody: [], lowContrast: [], overflow: 0, wordBreak: "keep-all" },
      `a11y ${file} ${width}`,
    );
    // 전체 페이지 캡처에서 고정 하단 메뉴가 본문 중간을 가리지 않게 문서 끝에 둔다.
    await evaluate(`document.querySelector("[data-bottom-nav]")?.style.setProperty("position", "static")`);
    const { cssContentSize: size } = await send("Page.getLayoutMetrics");
    const { data } = await send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 },
    });
    fs.writeFileSync(path.join(OUT, `${file}-${width}.png`), Buffer.from(data, "base64"));
    console.log(`ok: a11y + screenshot ${file} ${width}`);
  }
}

// React가 관리하는 입력은 실제 입력 이벤트로 채운다.
const SIGN = 'main form:has(input[name="document_id"])';
const REVOKE = 'main form:has(input[name="record_id"])';
async function type(form, value) {
  await evaluate(`(() => { const input = document.querySelector('${form} input[name="signed_name"]'); input.focus(); input.select(); })()`);
  await send("Input.insertText", { text: value });
}
const choose = (form, text) =>
  evaluate(`(() => {
    const select = document.querySelector('${form} select');
    const option = [...select.options].find((item) => item.textContent.includes(${JSON.stringify(text)}));
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, option.value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
async function key(name, code, keyCode, text) {
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: name, code, windowsVirtualKeyCode: keyCode, text });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code, windowsVirtualKeyCode: keyCode });
}
const confirmAndSubmit = (form) =>
  evaluate(`(() => {
    document.querySelector('${form} input[name="confirm"]').click();
    document.querySelector('${form}').requestSubmit();
  })()`);
const saved = (intent) =>
  waitFor(`location.search === "?saved=${intent}" && document.querySelector('main [role="status"]') !== null`);

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  assert.equal((await records()).length, 0);

  await login("guardian@khcenter.test", "Guardian1234!");
  await goto(`/consent/${child}/history`);
  if ((await bodyText()).includes("아직 서명한 동의서가 없습니다")) await shot(`/consent/${child}/history`, "00-history-empty");
  for (const [kind, file] of [
    ["privacy", "01-privacy"],
    ["sensitive", "02-sensitive"],
    ["legal_rep", "03-under14-legal-rep"],
    ["voucher", "04-voucher"],
  ]) {
    await shot(`/consent/${child}/${kind}`, file);
    const text = await bodyText();
    assert.ok(text.includes("초안 · 확정 전") && text.includes("서명하기"), `${kind} draft notice and form`);
    assert.ok(!/주민등록번호|고유식별/.test(text), "no resident registration number consent");
  }

  // 이름이 다르면 저장되지 않고 입력은 남는다.
  await goto(`/consent/${child}/privacy`);
  await type(SIGN, "아무개");
  await confirmAndSubmit(SIGN);
  await waitFor(`document.querySelector('main [role="alert"]')?.innerText.includes("보호자 이름과 같아야")`);
  assert.equal(await evaluate(`document.querySelector('${SIGN} input[name="signed_name"]').value`), "아무개");
  assert.equal((await records()).length, 0);
  console.log("ok: wrong name rejected, input kept");

  // 키보드만으로 서명: 성명 → Tab → Space(확인) → Tab → Enter.
  await goto(`/consent/${child}/privacy`);
  await type(SIGN, "김보호");
  await key("Tab", "Tab", 9);
  await key(" ", "Space", 32, " ");
  await key("Tab", "Tab", 9);
  await key("Enter", "Enter", 13, "\r");
  await saved("sign");
  let rows = await records();
  assert.deepEqual([rows.length, rows[0].method, rows[0].conducted_by_user_id], [1, "guardian_login", null]);
  console.log("ok: guardian signed with keyboard only");
  await goto(`/consent/${unlinked}/privacy`).catch(() => {});
  assert.ok(!(await bodyText()).includes("이지우"), "guardian cannot open an unlinked child");
  console.log("ok: unlinked child hidden from guardian");

  await setLegalRep(false);
  await goto(`/consent/${child}/sensitive`);
  assert.ok((await bodyText()).includes("법정대리인으로 표시된 보호자만"));
  assert.equal(await evaluate(`document.querySelectorAll("main form").length`), 0);
  await setLegalRep(true);
  console.log("ok: non legal representative gets no form under 14");

  await login("owner@khcenter.test", "Owner1234!");
  await goto(`/consent/${child}/sensitive`);
  await choose(SIGN, "김보호");
  await type(SIGN, "김보호");
  await confirmAndSubmit(SIGN);
  await saved("sign");
  await shot(`/consent/${child}/sensitive`, "05-staff-in-person-and-revoke");
  await goto(`/consent/${child}/sensitive`);
  await evaluate(`document.querySelector("main details").open = true`);
  await choose(REVOKE, "김보호");
  await type(REVOKE, "김보호");
  await confirmAndSubmit(REVOKE);
  await saved("revoke");
  rows = await records();
  assert.equal(rows.length, 3);
  assert.deepEqual(
    [rows[1].method, rows[1].conducted_by_name, rows[2].action, rows[2].supersedes_id],
    ["in_person", "김원장", "revoke", rows[1].id],
  );
  const history = await bodyText();
  for (const part of ["진행 직원 김원장", "보호자 로그인 서명", "법정대리인", "문서 버전 v1-draft", "철회 기록", "철회됨", "유효"]) {
    assert.ok(history.includes(part), `history shows ${part}`);
  }
  console.log("ok: in-person sign and revoke recorded with conducting staff");
  await shot(`/consent/${child}/history`, "06-history");

  await login("therapist@khcenter.test", "Therapist1234!");
  await goto(`/consent/${child}/privacy`);
  assert.ok((await bodyText()).includes("열람만"));
  assert.equal(await evaluate(`document.querySelectorAll("main form").length`), 0);
  console.log("ok: therapist is read only");

  assert.deepEqual(errors, [], "no browser exceptions");
} finally {
  await setLegalRep(true);
  // append-only 테이블: 이 실행이 만든 가짜 서명만, 트리거를 의도적으로 끄고 정리한다.
  await db.query("BEGIN");
  await db.query("ALTER TABLE consent_records DISABLE TRIGGER consent_records_append_only");
  await db.query("DELETE FROM consent_records WHERE client_id = $1 AND signed_at >= $2", [child, startedAt]);
  await db.query("ALTER TABLE consent_records ENABLE TRIGGER consent_records_append_only");
  await db.query("COMMIT");
  await db.end();
  ws.close();
  chrome.kill();
}
