"use client";

import { createContext, useContext } from "react";
import type { Locale } from "./config";
import { dictionaries, type Messages } from "./dictionary";

const LocaleContext = createContext<Locale>("en");

/** Set once in the root layout with the locale resolved on the server. */
export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** Messages in client components: `const t = useT(); t.accounts.title` */
export function useT(): Messages {
  return dictionaries[useContext(LocaleContext)];
}
