// Pure helpers for electronic signature validation, hashing, and request metadata.
// Used by server actions, DB writers, and unit tests (no DB or Next.js imports).
import { createHash } from "node:crypto";
import { isIP } from "node:net";

export const PNG_DATA_URL_PREFIX = "data:image/png;base64,";
export const MAX_SIGNATURE_BYTES = 200 * 1024;
export const MAX_SIGNATURE_DATA_URL_LENGTH = 280_000;
export const MAX_USER_AGENT_LENGTH = 512;
export const MAX_SIGNER_NAME_LENGTH = 80;

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const BASE64_RE = /^[A-Za-z0-9+/]+=*$/;

export type SignaturePngError = "empty" | "invalid_format" | "too_large" | "invalid_png";

export type SignaturePngResult =
  | { ok: true; dataUrl: string; sha256: string; byteLength: number }
  | { ok: false; error: SignaturePngError };

export function sha256Hex(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

export function validateSignaturePngDataUrl(
  raw: unknown,
  options?: { maxBytes?: number; maxDataUrlLength?: number },
): SignaturePngResult {
  const maxBytes = options?.maxBytes ?? MAX_SIGNATURE_BYTES;
  const maxDataUrlLength = options?.maxDataUrlLength ?? MAX_SIGNATURE_DATA_URL_LENGTH;

  if (typeof raw !== "string") return { ok: false, error: "empty" };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "empty" };
  if (!trimmed.startsWith(PNG_DATA_URL_PREFIX)) {
    return { ok: false, error: "invalid_format" };
  }
  if (trimmed.length > maxDataUrlLength) {
    return { ok: false, error: "too_large" };
  }

  const base64 = trimmed.slice(PNG_DATA_URL_PREFIX.length);
  if (!base64 || base64.length % 4 !== 0 || !BASE64_RE.test(base64)) {
    return { ok: false, error: "invalid_format" };
  }

  const buffer = Buffer.from(base64, "base64");
  if (buffer.byteLength === 0) return { ok: false, error: "empty" };
  if (buffer.byteLength > maxBytes) return { ok: false, error: "too_large" };
  if (buffer.byteLength < PNG_MAGIC.byteLength || !buffer.subarray(0, 8).equals(PNG_MAGIC)) {
    return { ok: false, error: "invalid_png" };
  }

  const normalizedDataUrl = `${PNG_DATA_URL_PREFIX}${base64}`;
  return {
    ok: true,
    dataUrl: normalizedDataUrl,
    sha256: sha256Hex(buffer),
    byteLength: buffer.byteLength,
  };
}

export function normalizeSignerName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed || trimmed.length > MAX_SIGNER_NAME_LENGTH) return null;
  return trimmed;
}

export type SessionContentSnapshot = {
  appointmentId: string;
  clientId: string;
  startAt: string | Date;
  endAt: string | Date;
  serviceLabel?: string | null;
  sessionNoteId?: string | null;
  noteVersion?: number | null;
  docVersion?: string | null;
};

export function buildSessionContentPayload(snapshot: SessionContentSnapshot): string {
  const toIso = (v: string | Date) => (v instanceof Date ? v.toISOString() : new Date(v).toISOString());
  const canonical = {
    appointmentId: snapshot.appointmentId,
    clientId: snapshot.clientId,
    docVersion: snapshot.docVersion ?? "11ho-session-v1",
    endAt: toIso(snapshot.endAt),
    noteVersion: snapshot.noteVersion ?? null,
    serviceLabel: (snapshot.serviceLabel ?? "").trim(),
    sessionNoteId: snapshot.sessionNoteId ?? null,
    startAt: toIso(snapshot.startAt),
  };
  return JSON.stringify(canonical);
}

export function buildSessionContentHash(snapshot: SessionContentSnapshot): string {
  return sha256Hex(buildSessionContentPayload(snapshot));
}

export type GuardianPackageContentSnapshot = {
  clientId: string;
  monthKey: string;
  docVersion?: string | null;
  signerName?: string | null;
};

export function buildGuardianPackageContentHash(snapshot: GuardianPackageContentSnapshot): string {
  const canonical = {
    clientId: snapshot.clientId,
    docVersion: snapshot.docVersion ?? "11ho-v1",
    monthKey: snapshot.monthKey,
    signerName: (snapshot.signerName ?? "").trim(),
  };
  return sha256Hex(JSON.stringify(canonical));
}

export type HeaderReader = {
  get(name: string): string | null | undefined;
};

export function parseClientIp(headers: HeaderReader): string | null {
  const candidates: string[] = [];
  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) candidates.push(first);
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) candidates.push(realIp);
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) candidates.push(cfIp);

  for (const candidate of candidates) {
    if (isIP(candidate) !== 0) return candidate;
  }
  return null;
}

export function parseUserAgent(headers: HeaderReader): string | null {
  const raw = headers.get("user-agent")?.trim();
  if (!raw) return null;
  return raw.slice(0, MAX_USER_AGENT_LENGTH);
}

export function shortHash(sha256: string | null | undefined, length = 12): string {
  if (!sha256) return "";
  return sha256.slice(0, length);
}
