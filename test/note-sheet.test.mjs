import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const out = ts.transpileModule(fs.readFileSync(path.resolve("src/lib/notes.ts"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const file = path.join(os.tmpdir(), `khcenter-notes-${process.pid}.mjs`);
fs.writeFileSync(file, out);
process.on("exit", () => fs.rmSync(file, { force: true }));
const { noteSheetRows, EMPTY_NOTE_CONTENT } = await import(pathToFileURL(file).href);

const label = (code) => ({ speech: "언어치료" })[code] ?? code;

test("note sheet: area label, filled and blank fields", () => {
  const rows = noteSheetRows({ ...EMPTY_NOTE_CONTENT, domain: "speech", goal: " ㅅ 소리 ", activity: "" }, label);
  assert.deepEqual(rows[0], { label: "영역", value: "언어치료" });
  assert.deepEqual(rows[1], { label: "목표", value: "ㅅ 소리" });
  assert.deepEqual(rows[2], { label: "활동", value: "—" });
  assert.equal(rows.length, 6);
});

test("note sheet: 'other' area appends its memo; no area prints a dash", () => {
  assert.equal(noteSheetRows({ ...EMPTY_NOTE_CONTENT, domain: "other", domain_memo: "놀이" }, label)[0].value, "other (놀이)");
  assert.equal(noteSheetRows(EMPTY_NOTE_CONTENT, label)[0].value, "—");
});
