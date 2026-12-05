"use server";

import { redirect } from "next/navigation";
import {
  clearSessionCookie,
  findUserForLogin,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { pool } from "@/lib/db";

export async function loginAction(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) redirect("/login?error=empty");

  const user = await findUserForLogin(pool, email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    redirect("/login?error=invalid");
  }

  await setSessionCookie({
    userId: user.id,
    tenantId: user.tenant_id,
    name: user.name,
    email,
    role: user.role,
  });
  redirect("/");
}

export async function logoutAction() {
  await clearSessionCookie();
  redirect("/login");
}
