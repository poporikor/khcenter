import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import pg from "pg";
import { ADMIN_URL, APP_DB, loadEnv } from "./env.mjs";

loadEnv();
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const PORT = 9224;
const CHROME = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].find((candidate) => fs.existsSync(candidate));
const TENANT = "11111111-1111-4111-8111-111111111111";
const ROOM = "3층 검증실";

const adminUrl = new URL(ADMIN_URL);
adminUrl.pathname = `/${APP_DB}`;
const db = new pg.Client({ connectionString: adminUrl.toString() });
await db.connect();

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "khcenter-verify-"));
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
let postCount = 0;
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
  if (data.method === "Network.requestWillBeSent" && data.params.request.method === "POST") {
    postCount += 1;
  }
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
function selectByText(selector, text) {
  return `(() => {
    const select = document.querySelector(${JSON.stringify(selector)});
    const option = [...select.options].find((item) => item.textContent.includes(${JSON.stringify(text)}));
    if (!option) throw new Error("missing option " + ${JSON.stringify(text)});
    select.value = option.value;
    return option.value;
  })()`;
}
function setValue(selector, value) {
  return `(() => {
    const input = document.querySelector(${JSON.stringify(selector)});
    if (!input) throw new Error("missing input " + ${JSON.stringify(selector)});
    input.value = ${JSON.stringify(value)};
    return true;
  })()`;
}
async function submitForm() {
  await evaluate(`document.getElementById("appointment-form").requestSubmit()`);
  await waitFor(`document.readyState === "complete"`);
  await sleep(900);
}

// Removes only the rows this script creates, so it can be rerun against the seeded dev DB.
const cleanup = () =>
  db.query(
    `DELETE FROM appointments WHERE tenant_id = $1 AND (room = $2 OR makeup_for_id IN
       (SELECT id FROM appointments WHERE tenant_id = $1 AND room = $2))`,
    [TENANT, ROOM],
  );
let reviewNoteId;

try {
  await cleanup();
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");

  await login("owner@khcenter.test", "Owner1234!");

  await goto(`${BASE}/schedule/new?date=2026-12-09`);
  await evaluate(selectByText('select[name="client_id"]', "김하늘"));
  await evaluate(selectByText('select[name="staff_id"]', "박치료"));
  await evaluate(setValue('input[name="room"]', ROOM));
  await evaluate(setValue('input[name="date"]', "2026-12-09"));
  await evaluate(setValue('input[name="start_time"]', "14:00"));
  await evaluate(setValue('input[name="duration"]', "40"));
  await submitForm();
  await waitFor(`location.search.includes("saved=created")`);
  await waitFor(`document.querySelector('[role="status"]')?.innerText.includes("일정을 등록")`);
  console.log("ok: single appointment created");

  const single = (
    await db.query(
      `SELECT id FROM appointments WHERE tenant_id=$1 AND room=$2 AND status='scheduled'
       AND start_at = '2026-12-09 14:00:00+09' LIMIT 1`,
      [TENANT, ROOM],
    )
  ).rows[0];
  assert.ok(single?.id, "created single appointment row exists");

  await goto(`${BASE}/schedule/new?date=2026-12-11`);
  await evaluate(selectByText('select[name="client_id"]', "이지우"));
  await evaluate(selectByText('select[name="staff_id"]', "최치료"));
  await evaluate(setValue('input[name="room"]', ROOM));
  await evaluate(setValue('input[name="date"]', "2026-12-11"));
  await evaluate(setValue('input[name="start_time"]', "16:00"));
  await evaluate(setValue('input[name="duration"]', "40"));
  await evaluate(`document.querySelector('input[name="repeat"][value="weekly"]').click()`);
  await waitFor(`document.querySelector('input[name="until"]') !== null`);
  await evaluate(setValue('input[name="until"]', "2026-12-25"));
  await submitForm();
  await waitFor(`location.search.includes("saved=series")`);
  await waitFor(`document.querySelector('[role="status"]')?.innerText.includes("반복 일정을 등록")`);
  const seriesRows = (
    await db.query(
      `SELECT id, start_at FROM appointments
       WHERE tenant_id=$1 AND room=$2 AND series_id IS NOT NULL
       ORDER BY start_at`,
      [TENANT, ROOM],
    )
  ).rows;
  assert.equal(seriesRows.length, 3, "weekly series created 3 occurrences");
  console.log("ok: weekly series created");

  await goto(`${BASE}/schedule/new?date=2026-12-11`);
  await evaluate(selectByText('select[name="client_id"]', "김하늘"));
  await evaluate(selectByText('select[name="staff_id"]', "최치료"));
  await evaluate(setValue('input[name="room"]', "다른 검증실"));
  await evaluate(setValue('input[name="date"]', "2026-12-11"));
  await evaluate(setValue('input[name="start_time"]', "16:20"));
  await evaluate(setValue('input[name="duration"]', "40"));
  await submitForm();
  await waitFor(`document.querySelector('[role="alert"]')?.innerText.includes("이미 다른 회기")`);
  console.log("ok: therapist overlap blocked");

  await goto(`${BASE}/schedule/${single.id}/edit`);
  await evaluate(setValue('input[name="start_time"]', "15:00"));
  await submitForm();
  await waitFor(`location.search.includes("saved=1")`);
  console.log("ok: appointment edit saved");

  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await goto(`${BASE}/schedule?view=week&date=2026-12-09`);
  assert.equal(
    await evaluate(`document.querySelectorAll("table thead th[scope=col]").length`),
    8,
    "timetable has a time column and seven days",
  );
  await evaluate(`document.querySelector('[data-appointment-id="${single.id}"]').click()`);
  const attendance = `document.querySelector('[data-schedule-detail] select[name="status"]')`;
  const chooseStatus = (value) =>
    evaluate(`(() => {
      const select = ${attendance};
      if (![...select.options].some((option) => option.value === ${JSON.stringify(value)})) {
        select.add(new Option("x", ${JSON.stringify(value)}));
      }
      select.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      select.value = ${JSON.stringify(value)};
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    })()`);
  await waitFor(`document.querySelector('[data-schedule-detail]').innerText.includes(${JSON.stringify(ROOM)})`);
  await chooseStatus("done");
  await waitFor(`document.querySelector('[data-schedule-detail] [data-attendance-state="saved"]') !== null`);
  const recorded = await db.query("SELECT status FROM appointments WHERE id = $1", [single.id]);
  assert.equal(recorded.rows[0].status, "done");
  await chooseStatus("bogus");
  await waitFor(`document.querySelector('[data-schedule-detail] [data-attendance-state="error"]') !== null`);
  await waitFor(`${attendance}.value === "done"`);

  // Keyboard arrow movement must not save. Enter (an explicit confirmation) may save.
  await evaluate(`${attendance}.focus(); true`);
  const postsBeforeArrows = postCount;
  const statusBeforeArrows = await evaluate(`${attendance}.value`);
  const pressKey = async (key, code, keyCode) => {
    await send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
    });
    await send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
    });
  };
  await pressKey("ArrowDown", "ArrowDown", 40);
  await pressKey("ArrowDown", "ArrowDown", 40);
  await sleep(500);
  const statusAfterArrows = await evaluate(`${attendance}.value`);
  assert.notEqual(statusAfterArrows, statusBeforeArrows, "arrow keys moved the closed select");
  assert.equal(postCount, postsBeforeArrows, "arrow keys alone sent no save request");
  console.log("ok: closed select arrow keys do not save");
  await pressKey("Enter", "Enter", 13);
  await waitFor(`document.querySelector('[data-schedule-detail] [data-attendance-state="saved"]') !== null`);
  assert.ok(postCount > postsBeforeArrows, "Enter sent a save request");
  const keyboardSaved = await db.query("SELECT status FROM appointments WHERE id = $1", [single.id]);
  assert.equal(keyboardSaved.rows[0].status, statusAfterArrows, "Enter saved the keyboard selection");
  console.log("ok: Enter saves the keyboard selection");

  // The narrow-screen list holds a second copy of this select. A copy that saw the
  // status change elsewhere must still save when the old value is picked again.
  const listCopy = `[...document.querySelectorAll('select[name="status"]')].find((select) => {
    const item = select.closest("li");
    return !select.closest("[data-schedule-detail]") && item.innerText.includes(${JSON.stringify(ROOM)}) && item.innerText.includes("15:00");
  })`;
  const pick = (select, value) =>
    evaluate(`(() => {
      const target = ${select};
      target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      target.value = ${JSON.stringify(value)};
      target.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    })()`);
  const other = statusAfterArrows === "scheduled" ? "done" : "scheduled";
  await pick(listCopy, other);
  await waitFor(`${attendance}.value === ${JSON.stringify(other)} && ${attendance}.getAttribute("aria-busy") === "false"`);
  await pick(attendance, statusAfterArrows);
  await sleep(3000);
  const restored = await db.query("SELECT status FROM appointments WHERE id = $1", [single.id]);
  assert.equal(restored.rows[0].status, statusAfterArrows, "a stale copy saves the previous value again");
  console.log("ok: previous value can be picked again after another copy changed it");
  await send("Emulation.clearDeviceMetricsOverride");
  console.log("ok: attendance recorded");

  await goto(`${BASE}/schedule/${single.id}/edit`);
  await evaluate(`document.getElementById("cancel-one").requestSubmit()`);
  await waitFor(`location.search.includes("saved=canceled")`);
  console.log("ok: appointment cancelled");

  await goto(`${BASE}/schedule/makeup?from=${single.id}`);
  await evaluate(setValue('input[name="date"]', "2026-12-12"));
  await evaluate(setValue('input[name="start_time"]', "15:00"));
  await evaluate(setValue('input[name="duration"]', "40"));
  await submitForm();
  await waitFor(`location.search.includes("saved=makeup")`);
  const makeup = (
    await db.query(
      `SELECT id FROM appointments WHERE tenant_id=$1 AND makeup_for_id=$2 AND status <> 'canceled'`,
      [TENANT, single.id],
    )
  ).rows[0];
  assert.ok(makeup?.id, "makeup appointment row exists");
  const link = (
    await db.query(
      `SELECT m.service_registration_id AS m_reg, s.service_registration_id AS s_reg,
              m.end_at - m.start_at AS m_len, s.end_at - s.start_at AS s_len
       FROM appointments m JOIN appointments s ON s.id = m.makeup_for_id WHERE m.id = $1`,
      [makeup.id],
    )
  ).rows[0];
  assert.equal(link.m_reg, link.s_reg, "makeup inherits the missed session service link");
  assert.deepEqual(link.m_len, link.s_len, "makeup keeps the missed session length");
  console.log("ok: makeup appointment created");

  await goto(`${BASE}/schedule/makeup?from=${single.id}`);
  await evaluate(setValue('input[name="date"]', "2026-12-13"));
  await evaluate(setValue('input[name="start_time"]', "15:00"));
  await evaluate(setValue('input[name="duration"]', "40"));
  await submitForm();
  await waitFor(`document.querySelector('[role="alert"]')?.innerText.includes("이미 같은 보강")`);
  console.log("ok: duplicate makeup blocked");

  const seriesFirst = seriesRows[0];
  // 이미 완료 처리된 회기는 "이 회기부터 전체"에서 바뀌지 않아야 한다.
  await db.query("UPDATE appointments SET status = 'done' WHERE id = $1", [seriesRows[1].id]);
  await goto(`${BASE}/schedule/${seriesFirst.id}/edit`);
  await evaluate(setValue('input[name="start_time"]', "17:00"));
  await evaluate(`document.querySelector('input[name="scope"][value="future"]').click()`);
  await waitFor(`document.body.innerText.includes("예정 2회가 바뀌고")`);
  await submitForm();
  await waitFor(`location.search.includes("saved=1")`);
  const shifted = await db.query(
    `SELECT to_char(start_at AT TIME ZONE 'Asia/Seoul', 'HH24:MI') AS kst
     FROM appointments WHERE series_id = (SELECT series_id FROM appointments WHERE id = $1)
     ORDER BY start_at`,
    [seriesFirst.id],
  );
  assert.deepEqual(
    shifted.rows.map((row) => row.kst),
    ["17:00", "16:00", "17:00"],
    "series future edit changed scheduled occurrences and left the done one",
  );
  console.log("ok: series future edit saved");

  await goto(`${BASE}/schedule/${seriesFirst.id}/edit`);
  await evaluate(`(() => {
    const form = document.getElementById("cancel-future");
    if (!form) throw new Error("future cancel form missing");
    form.requestSubmit();
    return true;
  })()`);
  await waitFor(`location.search.includes("saved=canceled")`);
  const canceledSeries = await db.query(
    `SELECT status FROM appointments WHERE series_id = (SELECT series_id FROM appointments WHERE id = $1)`,
    [seriesFirst.id],
  );
  assert.deepEqual(
    canceledSeries.rows.map((row) => row.status).sort(),
    ["canceled", "canceled", "done"],
    "series future cancel cancelled scheduled occurrences and kept the done one",
  );
  console.log("ok: series future cancel saved");

  await login("therapist@khcenter.test", "Therapist1234!");
  await goto(`${BASE}/schedule?view=week&date=2026-12-09`);
  const therapistText = await evaluate("document.body.innerText");
  assert.ok(therapistText.includes("일정"), "therapist sees schedule");
  assert.ok(!therapistText.includes("일정 등록"), "therapist cannot create schedules");
  await goto(`${BASE}/schedule/new`);
  await waitFor(`location.pathname === "/"`);
  console.log("ok: therapist schedule create blocked");

  const reviewSource = (
    await db.query(
      `SELECT a.id, a.client_id
       FROM appointments a
       JOIN clients c ON c.id = a.client_id
       WHERE a.tenant_id = $1 AND c.name = '김하늘'
         AND NOT EXISTS (SELECT 1 FROM session_notes n WHERE n.appointment_id = a.id)
       ORDER BY a.start_at DESC LIMIT 1`,
      [TENANT],
    )
  ).rows[0];
  const owner = (
    await db.query("SELECT id FROM users WHERE tenant_id = $1 AND email = 'owner@khcenter.test'", [
      TENANT,
    ])
  ).rows[0];
  const reviewNote = await db.query(
    `INSERT INTO session_notes
       (tenant_id, appointment_id, content, status, created_by, updated_by)
     VALUES ($1, $2, $3::jsonb, 'review', $4, $4)
     RETURNING id`,
    [
      TENANT,
      reviewSource.id,
      JSON.stringify({
        domain: "speech",
        domain_memo: "",
        goal: "보호자에게 비공개인 검토 일지",
        activity: "",
        child_response: "",
        evaluation: "",
        next_plan: "",
      }),
      owner.id,
    ],
  );

  reviewNoteId = reviewNote.rows[0].id;

  await login("guardian@khcenter.test", "Guardian1234!");
  await gotoRedirect(`${BASE}/notes/${reviewSource.id}`, "/");
  console.log("ok: guardian note URL redirects");

  await goto(`${BASE}/schedule?view=week&date=2026-12-09`);
  const guardianText = await evaluate("document.body.innerText");
  assert.ok(!guardianText.includes("일정 등록"), "guardian cannot create schedules");
  assert.equal(await evaluate(`document.querySelectorAll('select[name="status"]').length`), 0);
  await goto(`${BASE}/clients/${reviewSource.client_id}`);
  assert.ok(
    !(await evaluate("document.body.innerText")).includes("보호자에게 비공개인 검토 일지"),
    "guardian screens hide review notes",
  );
  console.log("ok: guardian read-only schedule and review note hidden");

  if (errors.length > 0) {
    console.error("browser errors:", errors);
    process.exitCode = 1;
  }
} finally {
  ws.close();
  chrome.kill();
  if (reviewNoteId) await db.query("DELETE FROM session_notes WHERE id = $1", [reviewNoteId]);
  await cleanup();
  await db.end();
  await sleep(1000);
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch {}
}
