import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Pool } from "pg";
import { canManageClients } from "./validation";

export const SESSION_COOKIE = "khcenter_session";
export type Role = "owner" | "manager" | "therapist" | "guardian";
export type Session = {
  userId: string;
  tenantId: string;
  name: string;
  email: string;
  role: Role;
};

const SESSION_MAX_AGE = 60 * 60 * 8;

export const ROLE_LABEL: Record<Role, string> = {
  owner: "원장",
  manager: "실장",
  therapist: "치료사",
  guardian: "보호자",
};

export function verifyPassword(password: string, stored: string) {
  const [salt, expected] = stored.split(":");
  if (!salt || !expected) return false;
  const actual = scryptSync(password, salt, 64);
  const expectedBuffer = Buffer.from(expected, "hex");
  return actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer);
}

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value) throw new Error("AUTH_SECRET is required");
  return value;
}

function sign(value: string) {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

export function encodeSession(session: Session) {
  const payload = Buffer.from(
    JSON.stringify({ ...session, exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function decodeSession(token: string): Session | null {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Session & {
    exp: number;
  };
  if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
  return {
    userId: parsed.userId,
    tenantId: parsed.tenantId,
    name: parsed.name,
    email: parsed.email,
    role: parsed.role,
  };
}

export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    return decodeSession(token);
  } catch {
    return null;
  }
}

export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function requireManager(): Promise<Session> {
  const session = await requireSession();
  if (!canManageClients(session.role)) redirect("/");
  return session;
}

export async function setSessionCookie(session: Session) {
  (await cookies()).set(SESSION_COOKIE, encodeSession(session), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function findUserForLogin(pool: Pool, email: string) {
  const result = await pool.query<{
    id: string;
    tenant_id: string;
    name: string;
    role: Role;
    password_hash: string;
  }>("SELECT * FROM auth_lookup_user($1)", [email]);
  return result.rows[0] ?? null;
}
