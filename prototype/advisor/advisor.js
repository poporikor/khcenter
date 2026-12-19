// 어드바이저 자동 카드 시제품(docs/ai-session-note-design.md §7.3). AI 아님: 낱말 규칙 예시.
// file:// 로 바로 열 수 있어야 해서 ES 모듈이 아닌 일반 스크립트다.
(() => {
  const CHECK_SEC = 300;
  const MIN_CHARS = 200;
  const MAX_CARDS = 8;

  // src/lib/ai/adapter.ts 의 금지 표현 + §7.3 의 확정·점수·등급 표현. 걸리면 고치지 않고 버린다.
  const FORBIDDEN = [
    /진단|예후|완치|장애|또래|경도|중등도|중증/,
    /치료\s*(가능|될 것|호전 보임)/,
    /정상\s*(아동|범위|수준)/,
    /(확실|보장|단정)하/,
    /(이다|것이다|것입니다|겠다)\.?$/,
    /\d+\s*(점|등급|%)/,
    /성격|우울|불안/,
  ];

  /** "mm:ss 말" 줄들을 [{ at(초), text }] 로 바꾼다. */
  function parseScript(source) {
    return source.trim().split("\n").map((line) => {
      const [, m, s, text] = line.trim().match(/^(\d+):(\d\d) (.+)$/);
      return { at: Number(m) * 60 + Number(s), text };
    });
  }

  function createSession(rules, materials) {
    let heard = []; // 지난 검사 이후 들린 말
    const shown = new Set(); // 이미 보였거나 넘긴 제안
    return {
      hear(text) {
        heard.push(text);
      },
      check(at, { enabled, online }) {
        const lines = heard;
        heard = [];
        if (!enabled || !online || at < CHECK_SEC || shown.size >= MAX_CARDS) return null;
        if (lines.join("").length < MIN_CHARS) return null;
        for (const quote of [...lines].reverse()) {
          for (const rule of rules) {
            const material = materials[rule.material];
            if (!material || !rule.match.test(quote) || shown.has(rule.suggestion)) continue;
            if ([rule.possibility, rule.suggestion].some((s) => FORBIDDEN.some((p) => p.test(s)))) continue;
            shown.add(rule.suggestion);
            return { at, quote, possibility: rule.possibility, suggestion: rule.suggestion, material };
          }
        }
        return null;
      },
    };
  }

  globalThis.Advisor = { CHECK_SEC, MIN_CHARS, MAX_CARDS, parseScript, createSession };
})();
