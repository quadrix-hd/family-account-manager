import "server-only";
import { getSnapshot } from "@/lib/baserow/repository";
import { appConfig } from "@/lib/env";
import { accountIssues, completenessScore, effectiveLoginUrl } from "./completeness";
import type { Account, IssueKey, Provider, Snapshot } from "@/lib/types";

/** Account angereichert um abgeleitete Infos – wird an Client-Komponenten übergeben. */
export type AccountRow = Omit<Account, "secret"> & {
  issues: IssueKey[];
  score: number;
  effectiveLoginUrl: string;
  providerLogo: string | null;
  categoryIcon: string;
  categoryColor: string;
  personAvatar: string | null;
};

export function mediaUrl(fileName: string | undefined | null): string | null {
  return fileName ? `/api/media/${encodeURIComponent(fileName)}` : null;
}

export function enrich(snap: Snapshot): AccountRow[] {
  const disabled = appConfig.disabledChecks;
  const providers = new Map<number, Provider>(snap.providers.map((p) => [p.id, p]));
  const cats = new Map(snap.categories.map((c) => [c.id, c]));
  const persons = new Map(snap.persons.map((p) => [p.id, p]));
  return snap.accounts.map((a) => {
    const issues = accountIssues(a, providers, disabled);
    const cat = a.category ? cats.get(a.category.id) : undefined;
    // Chiffretext nicht an Listen/Client weiterreichen – nur hasSecret
    const { secret: _secret, ...rest } = a;
    void _secret;
    return {
      ...rest,
      issues,
      score: completenessScore(issues, disabled),
      effectiveLoginUrl: effectiveLoginUrl(a, providers),
      providerLogo: a.provider ? mediaUrl(providers.get(a.provider.id)?.logo?.name) : null,
      categoryIcon: cat?.icon ?? "",
      categoryColor: cat?.color ?? "",
      personAvatar: a.person ? mediaUrl(persons.get(a.person.id)?.avatar?.name) : null,
    };
  });
}

export async function loadAccountRows() {
  const snap = await getSnapshot();
  return { snap, rows: enrich(snap) };
}

export function computeStats(rows: AccountRow[], snap: Snapshot) {
  const active = rows.filter((r) => !r.archived);
  return {
    total: active.length,
    persons: snap.persons.length,
    complete: active.filter((r) => r.issues.length === 0).length,
    incomplete: active.filter((r) => r.issues.length > 0).length,
    unknownEmail: active.filter((r) => !r.loginEmail.trim() && !r.username.trim()).length,
    unknownPassword: active.filter((r) => !r.passwordStatus || r.passwordStatus === "Unbekannt").length,
    archived: rows.length - active.length,
    twoFactorActive: active.filter((r) => r.twoFactorStatus === "Aktiv").length,
  };
}

export function sortByUpdated(rows: AccountRow[]) {
  return [...rows].sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
}

/** Schlanke Optionen für Selects/Filter im Client */
export function lookupOptions(snap: Snapshot) {
  return {
    persons: snap.persons.map((p) => ({ id: p.id, name: p.name, avatar: mediaUrl(p.avatar?.name) })),
    categories: snap.categories.map((c) => ({ id: c.id, name: c.name, icon: c.icon, color: c.color })),
    providers: snap.providers.map((p) => ({
      id: p.id,
      name: p.name,
      loginUrl: p.loginUrl,
      categoryId: p.category?.id ?? null,
      logo: mediaUrl(p.logo?.name),
    })),
  };
}
export type LookupOptions = ReturnType<typeof lookupOptions>;
