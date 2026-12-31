import type { Locale } from "./config";
import { common } from "./messages/common";
import { options } from "./messages/options";
import { shell } from "./messages/shell";
import { auth } from "./messages/auth";
import { dashboard } from "./messages/dashboard";
import { accounts } from "./messages/accounts";
import { accountForm } from "./messages/accountForm";
import { accountDetail } from "./messages/accountDetail";
import { people } from "./messages/people";
import { categories } from "./messages/categories";
import { providers } from "./messages/providers";
import { incomplete } from "./messages/incomplete";
import { shares } from "./messages/shares";
import { importer } from "./messages/importer";
import { settings } from "./messages/settings";
import { vault } from "./messages/vault";
import { publicShare } from "./messages/publicShare";
import { search } from "./messages/search";
import { errors } from "./messages/errors";
import { setup } from "./messages/setup";

const areas = {
  common, options, shell, auth, dashboard, accounts, accountForm, accountDetail, people, categories,
  providers, incomplete, shares, importer, settings, vault, publicShare, search, errors, setup,
};

type Areas = typeof areas;
export type Messages = { [K in keyof Areas]: Areas[K]["de"] };

function build(locale: Locale): Messages {
  return Object.fromEntries(Object.entries(areas).map(([k, v]) => [k, v[locale]])) as Messages;
}

export const dictionaries: Record<Locale, Messages> = { de: build("de"), en: build("en") };

/** Label for a select option key; unknown (custom) Baserow options are shown as-is. */
export function optionLabel(
  t: Messages,
  field: "passwordStatus" | "passwordStatusShort" | "twoFactorStatus" | "accountStatus",
  key: string | null | undefined,
): string {
  if (!key) return "";
  return (t.options[field] as Record<string, string>)[key] ?? key;
}
