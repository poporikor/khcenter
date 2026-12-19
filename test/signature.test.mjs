import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import ts from "typescript";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "khcenter-sig-"));
const source = fs.readFileSync(path.resolve("src/lib/signature.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
}).outputText;
fs.writeFileSync(path.join(dir, "signature.js"), output);
process.on("exit", () => fs.rmSync(dir, { recursive: true, force: true }));

const require = createRequire(import.meta.url);
const {
  MAX_SIGNATURE_BYTES,
  MAX_USER_AGENT_LENGTH,
  PNG_DATA_URL_PREFIX,
  validateSignaturePngDataUrl,
  sha256Hex,
  normalizeSignerName,
  buildSessionContentHash,
  buildSessionContentPayload,
  buildGuardianPackageContentHash,
  parseClientIp,
  parseUserAgent,
  shortHash,
} = require(path.join(dir, "signature.js"));

// Minimal valid 1x1 transparent PNG
const VALID_PNG_BUFFER = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex",
);
const VALID_PNG_DATA_URL = `${PNG_DATA_URL_PREFIX}${VALID_PNG_BUFFER.toString("base64")}`;

test("validateSignaturePngDataUrl accepts a valid PNG data URL and returns sha256", () => {
  const result = validateSignaturePngDataUrl(VALID_PNG_DATA_URL);
  assert.equal(result.ok, true);
  assert.equal(result.dataUrl, VALID_PNG_DATA_URL);
  assert.equal(result.byteLength, VALID_PNG_BUFFER.byteLength);
  assert.equal(result.sha256, sha256Hex(VALID_PNG_BUFFER));
  assert.match(result.sha256, /^[0-9a-f]{64}$/);
});

test("validateSignaturePngDataUrl rejects empty, non-PNG prefix, invalid base64, and fake PNG bytes", () => {
  assert.deepEqual(validateSignaturePngDataUrl(""), { ok: false, error: "empty" });
  assert.deepEqual(validateSignaturePngDataUrl("   "), { ok: false, error: "empty" });
  assert.deepEqual(validateSignaturePngDataUrl(null), { ok: false, error: "empty" });
  assert.deepEqual(
    validateSignaturePngDataUrl("data:image/jpeg;base64,/9j/4AAQSkZJRg=="),
    { ok: false, error: "invalid_format" },
  );
  assert.deepEqual(
    validateSignaturePngDataUrl(`${PNG_DATA_URL_PREFIX}not!valid!base64`),
    { ok: false, error: "invalid_format" },
  );
  const notPng = Buffer.from("hello world, definitely not a png image");
  assert.deepEqual(
    validateSignaturePngDataUrl(`${PNG_DATA_URL_PREFIX}${notPng.toString("base64")}`),
    { ok: false, error: "invalid_png" },
  );
});

test("validateSignaturePngDataUrl rejects oversized PNG payloads", () => {
  const oversized = Buffer.concat([
    VALID_PNG_BUFFER,
    Buffer.alloc(MAX_SIGNATURE_BYTES + 16, 0xaa),
  ]);
  const dataUrl = `${PNG_DATA_URL_PREFIX}${oversized.toString("base64")}`;
  assert.deepEqual(validateSignaturePngDataUrl(dataUrl), { ok: false, error: "too_large" });

  // Custom smaller limit
  assert.deepEqual(
    validateSignaturePngDataUrl(VALID_PNG_DATA_URL, { maxBytes: 10 }),
    { ok: false, error: "too_large" },
  );
});

test("buildSessionContentHash and buildGuardianPackageContentHash are deterministic", () => {
  const snapA = {
    appointmentId: "11111111-1111-4111-8111-111111111111",
    clientId: "22222222-2222-4222-8222-222222222222",
    startAt: "2026-12-19T01:00:00.000Z",
    endAt: new Date("2026-12-19T01:40:00.000Z"),
    serviceLabel: " 언어재활 ",
    sessionNoteId: "33333333-3333-4333-8333-333333333333",
    noteVersion: 2,
    docVersion: "11ho-session-v1",
  };
  const snapB = {
    ...snapA,
    startAt: new Date("2026-12-19T01:00:00.000Z"),
    endAt: "2026-12-19T01:40:00.000Z",
    serviceLabel: "언어재활",
  };
  assert.equal(buildSessionContentPayload(snapA), buildSessionContentPayload(snapB));
  assert.equal(buildSessionContentHash(snapA), buildSessionContentHash(snapB));

  const changed = { ...snapA, noteVersion: 3 };
  assert.notEqual(buildSessionContentHash(snapA), buildSessionContentHash(changed));

  const pkgHash1 = buildGuardianPackageContentHash({
    clientId: snapA.clientId,
    monthKey: "2026-12",
    signerName: " 김보호 ",
  });
  const pkgHash2 = buildGuardianPackageContentHash({
    clientId: snapA.clientId,
    monthKey: "2026-12",
    signerName: "김보호",
  });
  assert.equal(pkgHash1, pkgHash2);
  assert.match(pkgHash1, /^[0-9a-f]{64}$/);
});

test("parseClientIp and parseUserAgent sanitize headers safely", () => {
  const makeHeaders = (map) => ({
    get(key) {
      return map[key.toLowerCase()] ?? null;
    },
  });

  assert.equal(
    parseClientIp(makeHeaders({ "x-forwarded-for": "203.0.113.10, 10.0.0.1" })),
    "203.0.113.10",
  );
  assert.equal(
    parseClientIp(makeHeaders({ "x-forwarded-for": "not-an-ip", "x-real-ip": "2001:db8::1" })),
    "2001:db8::1",
  );
  assert.equal(parseClientIp(makeHeaders({ "cf-connecting-ip": "198.51.100.5" })), "198.51.100.5");
  assert.equal(parseClientIp(makeHeaders({ "x-forwarded-for": "spoofed; DROP TABLE" })), null);

  assert.equal(parseUserAgent(makeHeaders({})), null);
  assert.equal(parseUserAgent(makeHeaders({ "user-agent": "   " })), null);
  const longUa = "A".repeat(MAX_USER_AGENT_LENGTH + 100);
  assert.equal(parseUserAgent(makeHeaders({ "user-agent": longUa })).length, MAX_USER_AGENT_LENGTH);
});

test("normalizeSignerName and shortHash behave cleanly", () => {
  assert.equal(normalizeSignerName("  김  보호 "), "김 보호");
  assert.equal(normalizeSignerName(""), null);
  assert.equal(normalizeSignerName("가".repeat(81)), null);
  assert.equal(shortHash("abcdef0123456789", 8), "abcdef01");
  assert.equal(shortHash(null), "");
});
