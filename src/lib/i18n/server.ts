import "server-only";
import { cookies, headers } from "next/headers";
import { isLocale, localeFromAcceptLanguage, LOCALE_COOKIE, type Locale } from "./config";
import { dictionaries, type Messages } from "./dictionary";

/**
 * Locale for the current request:
 *   1. cookie set via the language switcher
 *   2. APP_LOCALE from the environment (fixed default for an installation)
 *   3. browser language (Accept-Language), English as fallback
 */
export async function getLocale(): Promise<Locale> {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(c)) return c;
  const env = process.env.APP_LOCALE?.trim().toLowerCase();
  if (isLocale(env)) return env;
  return localeFromAcceptLanguage((await headers()).get("accept-language"));
}

/** Messages for the current request – use in server components, server actions and route handlers. */
export async function getT(): Promise<Messages> {
  return dictionaries[await getLocale()];
}

/** Both at once, e.g. when dates have to be formatted as well. */
export async function getI18n(): Promise<{ t: Messages; locale: Locale }> {
  const locale = await getLocale();
  return { t: dictionaries[locale], locale };
}
