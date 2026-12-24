import type { Account, IssueKey, Provider } from "@/lib/types";
import { safeHref } from "@/lib/utils";

/** Erkennung fehlender Informationen. Pure Functions – laufen auf Server und Client. */
export const ISSUE_LABELS: Record<IssueKey, string> = {
  login: "Login fehlt (E-Mail oder Benutzername)",
  password: "Passwortstatus unbekannt",
  owner: "Account-Inhaber unbekannt",
  recovery: "Recovery-Informationen fehlen",
  loginUrl: "Login-URL fehlt",
};

export const ISSUE_KEYS = Object.keys(ISSUE_LABELS) as IssueKey[];

export function accountIssues(
  a: Pick<Account, "loginEmail" | "username" | "passwordStatus" | "hasSecret" | "person" | "recovery" | "loginUrl" | "provider">,
  providerById: Map<number, Provider> | undefined,
  disabled: string[] = [],
): IssueKey[] {
  const out: IssueKey[] = [];
  const on = (k: IssueKey) => !disabled.includes(k);
  // Meist gibt es nur eines von beiden – fehlen beide, ist der Login unbekannt
  if (on("login") && !a.loginEmail.trim() && !a.username.trim()) out.push("login");
  if (on("password") && !a.hasSecret && (!a.passwordStatus || a.passwordStatus === "Unbekannt")) out.push("password");
  if (on("owner") && !a.person) out.push("owner");
  if (on("recovery") && !a.recovery.trim()) out.push("recovery");
  const prov = a.provider ? providerById?.get(a.provider.id) : undefined;
  const providerLogin = prov?.loginUrl || prov?.website || "";
  if (on("loginUrl") && !a.loginUrl.trim() && !providerLogin) out.push("loginUrl");
  return out;
}

/** 0–100 %: Anteil der erfüllten Prüfungen */
export function completenessScore(issues: IssueKey[], disabled: string[] = []): number {
  const total = ISSUE_KEYS.filter((k) => !disabled.includes(k)).length || 1;
  return Math.round(((total - issues.length) / total) * 100);
}

/** Effektive Login-URL: Account überschreibt Anbieter */
export function effectiveLoginUrl(a: Pick<Account, "loginUrl" | "provider">, providerById?: Map<number, Provider>): string {
  const prov = a.provider ? providerById?.get(a.provider.id) : undefined;
  return safeHref(a.loginUrl || prov?.loginUrl || prov?.website || "");
}
