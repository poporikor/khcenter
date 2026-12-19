import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import ts from "typescript";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "khcenter-locale-"));
for (const name of ["ko", "en", "ja", "vi", "tl", "index"]) {
  const source = fs.readFileSync(path.resolve(`src/lib/i18n/${name}.ts`), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  fs.writeFileSync(path.join(dir, `${name}.js`), output);
}
process.on("exit", () => fs.rmSync(dir, { recursive: true, force: true }));

const require = createRequire(import.meta.url);
const { detectLocale, mapLanguage, isLocale, LOCALE_COOKIE } = require(path.join(dir, "index.js"));

test("a saved locale beats browser languages and the cookie", () => {
  assert.equal(detectLocale({ stored: "vi", languages: ["en-US"], cookie: "ja" }), "vi");
});

test("browser languages map by prefix when nothing is saved", () => {
  assert.equal(detectLocale({ languages: ["ko"] }), "ko");
  assert.equal(detectLocale({ languages: ["ko-KR"] }), "ko");
  assert.equal(detectLocale({ languages: ["ko-KR", "en-US"] }), "ko");
  assert.equal(detectLocale({ languages: ["en-US"] }), "en");
  assert.equal(detectLocale({ languages: ["ja-JP"] }), "ja");
  assert.equal(detectLocale({ languages: ["vi-VN"] }), "vi");
  assert.equal(detectLocale({ languages: ["tl-PH"] }), "tl");
  assert.equal(detectLocale({ languages: ["fil-PH"] }), "tl");
});

test("the first matching browser language wins", () => {
  assert.equal(detectLocale({ languages: ["fr-FR", "ko-KR", "en-US"] }), "ko");
  assert.equal(detectLocale({ languages: ["fr-FR", "ja-JP", "en-US"] }), "ja");
  assert.equal(detectLocale({ languages: ["en-US", "ko-KR"] }), "en");
});

test("a saved cookie beats browser languages", () => {
  assert.equal(detectLocale({ languages: ["ko-KR"], cookie: "en" }), "en");
  assert.equal(detectLocale({ languages: ["ko-KR", "en-US"], cookie: "en" }), "en");
  assert.equal(detectLocale({ languages: ["en-US"], cookie: "ko" }), "ko");
});

test("without a saved value, browser match or cookie, Korean is the default", () => {
  assert.equal(detectLocale({}), "ko");
  assert.equal(detectLocale({ languages: [], cookie: null }), "ko");
});

test("an invalid saved value or cookie is ignored", () => {
  assert.equal(detectLocale({ stored: "xx", cookie: "de" }), "ko");
});

test("language mapping only matches allowed prefixes", () => {
  assert.equal(mapLanguage("ko"), "ko");
  assert.equal(mapLanguage("ko-KR"), "ko");
  assert.equal(mapLanguage("en-GB"), "en");
  assert.equal(mapLanguage("fil"), "tl");
  assert.equal(mapLanguage("de-DE"), null);
});

test("isLocale accepts only the five locales and the cookie name is stable", () => {
  for (const value of ["ko", "en", "ja", "vi", "tl"]) assert.equal(isLocale(value), true);
  assert.equal(isLocale("fr"), false);
  assert.equal(isLocale(undefined), false);
  assert.equal(LOCALE_COOKIE, "kh_locale");
});
