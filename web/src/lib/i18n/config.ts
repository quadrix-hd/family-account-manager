/** Shared i18n configuration (safe for server and client). */
export const LOCALES = ["de", "en"] as const;
export type Locale = (typeof LOCALES)[number];
/** localStorage key of the chosen UI language */
export const LOCALE_COOKIE = "fam_locale";
export const LOCALE_NAMES: Record<Locale, string> = { de: "Deutsch", en: "English" };
/** BCP-47 tag for Intl formatting */
export const INTL_LOCALE: Record<Locale, string> = { de: "de-DE", en: "en-GB" };

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

/**
 * Picks the best locale from an Accept-Language header ("de-DE,de;q=0.9,en;q=0.8").
 * Falls back to English for any language we don't ship.
 */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale {
  if (!header) return "en";
  const ranked = header
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { lang: tag.toLowerCase().split("-")[0], q: q ? Number(q) : 1 };
    })
    .filter((x) => x.lang && !Number.isNaN(x.q))
    .sort((a, b) => b.q - a.q);
  return ranked.find((x) => isLocale(x.lang))?.lang as Locale | undefined ?? "en";
}
