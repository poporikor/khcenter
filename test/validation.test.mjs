import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const source = fs.readFileSync(path.resolve("src/lib/validation.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const compiled = path.join(os.tmpdir(), `khcenter-validation-${process.pid}.mjs`);
fs.writeFileSync(compiled, output);
process.on("exit", () => fs.rmSync(compiled, { force: true }));

const { canManageClients, isUuid, validateClientInput, validateGuardianInput } = await import(
  pathToFileURL(compiled).href
);

const client = (overrides = {}) => ({
  name: "김하늘",
  birthDate: "2020-02-29",
  gender: "female",
  ageGroup: "child",
  status: "active",
  primaryStaffId: "",
  referralSource: "지역아동센터",
  memo: "",
  ...overrides,
});

const guardian = (overrides = {}) => ({
  name: "김보호",
  relation: "mother",
  phone: "010-0000-0001",
  email: "guardian@example.com",
  ...overrides,
});

test("valid client and guardian input passes", () => {
  assert.deepEqual(validateClientInput(client()), {});
  assert.deepEqual(validateGuardianInput(guardian()), {});
});

test("client rejects missing name and bad dates", () => {
  assert.equal(validateClientInput(client({ name: " " })).name, "clientNameRequired");
  assert.ok(validateClientInput(client({ birthDate: "" })).birthDate);
  assert.ok(validateClientInput(client({ birthDate: "2021-02-30" })).birthDate);
  assert.ok(validateClientInput(client({ birthDate: "2999-01-01" })).birthDate);
});

test("client rejects unknown enums and overlong text", () => {
  const errors = validateClientInput(
    client({ gender: "unknown", ageGroup: "senior", status: "deleted", memo: "x".repeat(2001) }),
  );
  assert.ok(errors.gender);
  assert.ok(errors.ageGroup);
  assert.ok(errors.status);
  assert.ok(errors.memo);
});

test("guardian rejects bad phone, email and relation", () => {
  const errors = validateGuardianInput(
    guardian({ relation: "friend", phone: "12ab", email: "not-an-email" }),
  );
  assert.ok(errors.relation);
  assert.ok(errors.phone);
  assert.ok(errors.email);

  assert.deepEqual(validateGuardianInput(guardian({ phone: "", email: "" })), {});
});

test("uuid check accepts only canonical ids", () => {
  assert.equal(isUuid("11111111-1111-4111-8111-111111111111"), true);
  assert.equal(isUuid("not-a-uuid"), false);
});

test("only owner and manager can manage clients", () => {
  assert.equal(canManageClients("owner"), true);
  assert.equal(canManageClients("manager"), true);
  assert.equal(canManageClients("therapist"), false);
  assert.equal(canManageClients("guardian"), false);
});
