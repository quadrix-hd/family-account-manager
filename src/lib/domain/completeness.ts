import type { Account, IssueKey, Provider } from "@/lib/types";
import { safeHref } from "@/lib/utils";
import type { Messages } from "@/lib/i18n/dictionary";

/** Detection of missing information. Pure functions – run on server and client. */
export const ISSUE_KEYS: IssueKey[] = ["login", "password", "owner", "recovery", "loginUrl"];

/** Localized label of a completeness check: `issueLabel(t, "login")` (same as `t.incomplete.issues[key]`). */
export function issueLabel(t: Messages, key: IssueKey): string {
  return t.incomplete.issues[key];
}

export function accountIssues(
  a: Pick<Account, "loginEmail" | "username" | "passwordStatus" | "hasSecret" | "person" | "recovery" | "loginUrl" | "provider">,
  providerById: Map<number, Provider> | undefined,
  disabled: string[] = [],
): IssueKey[] {
  const out: IssueKey[] = [];
  const on = (k: IssueKey) => !disabled.includes(k);
  // Usually only one of the two exists – if both are missing, the login is unknown
  if (on("login") && !a.loginEmail.trim() && !a.username.trim()) out.push("login");
  if (on("password") && !a.hasSecret && (!a.passwordStatus || a.passwordStatus === "unknown")) out.push("password");
  if (on("owner") && !a.person) out.push("owner");
  if (on("recovery") && !a.recovery.trim()) out.push("recovery");
  const prov = a.provider ? providerById?.get(a.provider.id) : undefined;
  const providerLogin = prov?.loginUrl || prov?.website || "";
  if (on("loginUrl") && !a.loginUrl.trim() && !providerLogin) out.push("loginUrl");
  return out;
}

/** 0–100 %: share of passed checks */
export function completenessScore(issues: IssueKey[], disabled: string[] = []): number {
  const total = ISSUE_KEYS.filter((k) => !disabled.includes(k)).length || 1;
  return Math.round(((total - issues.length) / total) * 100);
}

/** Effective login URL: account overrides provider */
export function effectiveLoginUrl(a: Pick<Account, "loginUrl" | "provider">, providerById?: Map<number, Provider>): string {
  const prov = a.provider ? providerById?.get(a.provider.id) : undefined;
  return safeHref(a.loginUrl || prov?.loginUrl || prov?.website || "");
}
