/**
 * Derived view data (v1 computed this on the server; v2 computes it in the browser from the snapshot).
 * Pure functions plus the `useAccountRows()` hook on top of the DataProvider.
 */
import { useMemo } from "react";
import { useData } from "@/lib/data";
import { accountIssues, completenessScore, effectiveLoginUrl } from "./completeness";
import type { Account, IssueKey, Provider, Snapshot } from "@/lib/types";

/** Account enriched with derived info. */
export type AccountRow = Omit<Account, "secret"> & {
  issues: IssueKey[];
  score: number;
  effectiveLoginUrl: string;
  providerLogo: string | null;
  categoryIcon: string;
  categoryColor: string;
  personAvatar: string | null;
};

/** v2: media are referenced by URL (`/api/media/<id>`); kept for v1 call sites. */
export function mediaUrl(url: string | undefined | null): string | null {
  return url || null;
}

export function enrich(snap: Snapshot, disabled: string[] = []): AccountRow[] {
  const providers = new Map<number, Provider>(snap.providers.map((p) => [p.id, p]));
  const cats = new Map(snap.categories.map((c) => [c.id, c]));
  const persons = new Map(snap.persons.map((p) => [p.id, p]));
  return snap.accounts.map((a) => {
    const issues = accountIssues(a, providers, disabled);
    const cat = a.category ? cats.get(a.category.id) : undefined;
    const { secret: _secret, ...rest } = a;
    void _secret;
    return {
      ...rest,
      issues,
      score: completenessScore(issues, disabled),
      effectiveLoginUrl: effectiveLoginUrl(a, providers),
      providerLogo: a.provider ? mediaUrl(providers.get(a.provider.id)?.logo?.url) : null,
      categoryIcon: cat?.icon ?? "",
      categoryColor: cat?.color ?? "",
      personAvatar: a.person ? mediaUrl(persons.get(a.person.id)?.avatar?.url) : null,
    };
  });
}

export function computeStats(rows: AccountRow[], snap: Snapshot) {
  const active = rows.filter((r) => !r.archived);
  return {
    total: active.length,
    persons: snap.persons.length,
    complete: active.filter((r) => r.issues.length === 0).length,
    incomplete: active.filter((r) => r.issues.length > 0).length,
    unknownEmail: active.filter((r) => !r.loginEmail.trim() && !r.username.trim()).length,
    unknownPassword: active.filter((r) => !r.hasSecret && (!r.passwordStatus || r.passwordStatus === "unknown")).length,
    archived: rows.length - active.length,
    twoFactorActive: active.filter((r) => r.twoFactorStatus === "active").length,
  };
}

export function sortByUpdated(rows: AccountRow[]) {
  return [...rows].sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
}

/** Lean options for selects/filters */
export function lookupOptions(snap: Snapshot) {
  return {
    persons: snap.persons.map((p) => ({ id: p.id, name: p.name, avatar: mediaUrl(p.avatar?.url) })),
    categories: snap.categories.map((c) => ({ id: c.id, name: c.name, icon: c.icon, color: c.color })),
    providers: snap.providers.map((p) => ({
      id: p.id,
      name: p.name,
      loginUrl: p.loginUrl,
      categoryId: p.category?.id ?? null,
      logo: mediaUrl(p.logo?.url),
    })),
  };
}
export type LookupOptions = ReturnType<typeof lookupOptions>;

const EMPTY: Snapshot = { accounts: [], persons: [], categories: [], providers: [], loadedAt: 0 };

/** Snapshot + enriched rows (completeness honours settings.completenessIgnore). */
export function useAccountRows() {
  const { data, settings, loading, error, refresh } = useData();
  const snap = data ?? EMPTY;
  const ignore = settings?.completenessIgnore;
  const rows = useMemo(() => enrich(snap, ignore ?? []), [snap, ignore]);
  return { snap, rows, settings, loading, error, refresh, ready: !!data };
}
