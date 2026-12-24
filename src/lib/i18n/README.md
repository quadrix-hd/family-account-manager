# Internationalization (i18n)

The UI ships in **German** and **English**. There is no i18n library – just typed dictionaries.

## How the language is chosen

1. Cookie `fam_locale` (set by the language switcher in the sidebar, settings and login page)
2. `APP_LOCALE` in `.env` (fixed default for an installation, `de` or `en`)
3. Browser language (`Accept-Language`), English as fallback

## Using messages

```tsx
// Server component, server action, route handler
import { getT, getI18n } from "@/lib/i18n/server";
const t = await getT();
const { t, locale } = await getI18n();      // when you also format dates

// Client component
import { useT, useLocale } from "@/lib/i18n/client";
const t = useT();
const locale = useLocale();

<h1>{t.accounts.title}</h1>
<p>{t.accounts.count(12)}</p>              // functions for interpolation / plurals
```

Dates and numbers: `formatDate(locale, iso, withTime?)`, `relativeTime(locale, iso)`, `formatNumber(locale, n)` from `@/lib/i18n/format`.

Select options (password status, 2FA, account status) are stored as language-neutral keys (`src/lib/options.ts`).
Show them with `optionLabel(t, "passwordStatus", key)` from `@/lib/i18n/dictionary`.

## Adding texts

Each area has its own file in `messages/` (e.g. `messages/accounts.ts`):

```ts
export const accounts = defineMessages({
  de: { title: "Accounts", count: (n: number) => `${n} ${n === 1 ? "Account" : "Accounts"}` },
  en: { title: "Accounts", count: (n: number) => `${n} ${n === 1 ? "account" : "accounts"}` },
});
```

German is the reference shape. TypeScript fails the build if the English side is missing a key
or has a different function signature, so translations can't silently go missing.

## Adding a language

Add the code to `LOCALES` in `config.ts`, add the matching object to every file in `messages/`
(`defineMessages` will need a third key – extend the type in `define.ts`) and an entry in `INTL_LOCALE`.
