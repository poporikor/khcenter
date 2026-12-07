import { cookies } from "next/headers";
import { getMessages, isLocale, LOCALE_COOKIE, defaultLocale, type Locale, type Messages } from "./index";

export async function getRequestLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : defaultLocale;
}

export async function getRequestMessages(): Promise<{ locale: Locale; messages: Messages }> {
  const locale = await getRequestLocale();
  return { locale, messages: getMessages(locale) };
}
