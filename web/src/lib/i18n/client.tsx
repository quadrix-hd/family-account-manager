import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { isLocale, localeFromAcceptLanguage, LOCALE_COOKIE, type Locale } from "./config";
import { dictionaries, type Messages } from "./dictionary";

type Ctx = { locale: Locale; setLocale: (l: Locale) => void };
const LocaleContext = createContext<Ctx>({ locale: "en", setLocale: () => {} });

/** Stored choice → installation default (from /api/config) → browser language → English. */
export function detectLocale(defaultLocale?: string): Locale {
  try {
    const saved = localStorage.getItem(LOCALE_COOKIE);
    if (isLocale(saved)) return saved;
  } catch {
    /* storage unavailable */
  }
  if (isLocale(defaultLocale)) return defaultLocale;
  return localeFromAcceptLanguage(navigator.languages?.join(",") || navigator.language);
}

export function I18nProvider({ defaultLocale, children }: { defaultLocale?: string; children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => detectLocale(defaultLocale));
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const setLocale = useCallback((l: Locale) => {
    try {
      localStorage.setItem(LOCALE_COOKIE, l);
    } catch {
      /* storage unavailable */
    }
    setLocaleState(l);
  }, []);
  return <LocaleContext.Provider value={{ locale, setLocale }}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext).locale;
}

export function useSetLocale(): (l: Locale) => void {
  return useContext(LocaleContext).setLocale;
}

/** Messages in components: `const t = useT(); t.accounts.title` */
export function useT(): Messages {
  return dictionaries[useContext(LocaleContext).locale];
}
