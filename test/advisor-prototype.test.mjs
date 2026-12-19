import assert from "node:assert/strict";
import test from "node:test";
import "../prototype/advisor/advisor.js";
import "../prototype/advisor/data.js";

const { CHECK_SEC, parseScript, createSession } = globalThis.Advisor;
const { scripts, rules, materials } = globalThis.AdvisorData;
const on = { enabled: true, online: true };

function run(script, flags = on) {
  const lines = parseScript(script.lines);
  const session = createSession(rules, materials);
  const cards = [];
  let online = true;
  for (let at = CHECK_SEC, from = 0; from <= lines.at(-1).at; from = at, at += CHECK_SEC) {
    const window = lines.filter((l) => l.at > from && l.at <= at);
    for (const { text } of window) {
      if (text.startsWith("[연결")) online = text === "[연결 복구]";
      else if (online) session.hear(text);
    }
    const card = session.check(at, { ...flags, online: flags.online && online });
    if (card) {
      assert.ok(window.some((l) => l.text === card.quote), "인용은 이번 구간 원문 그대로");
      cards.push(card);
    }
  }
  return cards;
}

test("대본별 카드 수와 반복 제안 없음", () => {
  const cards = scripts.map((s) => run(s));
  assert.deepEqual(cards.map((c) => c.length), [2, 3, 2, 0, 0]);
  for (const list of cards) assert.equal(new Set(list.map((c) => c.suggestion)).size, list.length);
});

test("꺼짐·연결 끊김이면 카드 없음", () => {
  assert.equal(run(scripts[0], { enabled: false, online: true }).length, 0);
  assert.equal(run(scripts[0], { enabled: true, online: false }).length, 0);
});

const filler = "가".repeat(200);
const one = (rule, { text = `${filler} 사과`, at = CHECK_SEC } = {}) => {
  const session = createSession([{ match: /사과/, material: "s1", possibility: "어려웠을 수 있어요", suggestion: "나눠 보세요", ...rule }], materials);
  session.hear(text);
  return session.check(at, on);
};

test("발생 조건과 금지 표현", () => {
  assert.ok(one({}));
  assert.equal(one({}, { text: "사과" }), null, "새 말 200자 미만");
  assert.equal(one({}, { at: CHECK_SEC - 1 }), null, "시작 5분 전");
  assert.equal(one({ material: "none" }), null, "승인 자료 없음");
  for (const possibility of ["발달 장애일 수 있어요", "말이 늦은 것이다", "이해 점수 3점일 수 있어요", "불안해서일 수 있어요"]) {
    assert.equal(one({ possibility }), null, possibility);
  }
});
