import { findCatalogByHost, nameFromDomain, registrableDomain, type CatalogEntry } from "@/lib/catalog/providers";
import type { ImportRecord } from "./csv";

export type ExistingProvider = { id: number; name: string; website: string; loginUrl: string; categoryId: number | null };
export type ExistingAccount = { id: number; name: string; providerId: number | null; loginEmail: string; username: string; hasSecret: boolean };
export type CategoryOpt = { id: number; name: string };

export type ProviderRef =
  | { kind: "existing"; id: number; name: string }
  | { kind: "new"; key: string; name: string; website: string; loginUrl: string; categoryName: string }
  | { kind: "none" };

export type PlanRow = {
  key: string;
  include: boolean;
  action: "create" | "addSecret" | "skip";
  reason?: string;
  name: string;
  provider: ProviderRef;
  categoryId: number | null;
  loginEmail: string;
  username: string;
  loginUrl: string;
  password: string;
  totp: string;
  note: string;
  personId: number | null;
  duplicateOf: number | null;
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function hostOf(url: string): string {
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`);
    return u.protocol === "http:" || u.protocol === "https:" ? u.hostname : "";
  } catch {
    return "";
  }
}

export function buildPlan(
  records: ImportRecord[],
  ctx: { providers: ExistingProvider[]; accounts: ExistingAccount[]; categories: CategoryOpt[]; personId: number | null; personName: string },
): PlanRow[] {
  const providerByDomain = new Map<string, ExistingProvider>();
  for (const p of ctx.providers)
    for (const u of [p.website, p.loginUrl]) {
      const h = hostOf(u);
      if (h) providerByDomain.set(registrableDomain(h), p);
    }
  const providerByName = new Map(ctx.providers.map((p) => [p.name.toLowerCase(), p]));
  const catByName = new Map(ctx.categories.map((c) => [c.name.toLowerCase(), c.id]));
  const newProviders = new Map<string, Extract<ProviderRef, { kind: "new" }>>();
  const seen = new Set<string>();

  const rows = records.map((r): PlanRow => {
    const host = hostOf(r.url);
    const isApp = /^android:\/\//i.test(r.url);
    let provider: ProviderRef = { kind: "none" };
    let catalog: CatalogEntry | undefined;
    if (host) {
      const reg = registrableDomain(host);
      catalog = findCatalogByHost(host);
      const existing =
        providerByDomain.get(reg) ??
        (catalog ? providerByName.get(catalog.name.toLowerCase()) ?? providerByName.get(catalog.name.split(" / ")[0].toLowerCase()) : undefined) ??
        providerByName.get(nameFromDomain(host).toLowerCase());
      if (existing) provider = { kind: "existing", id: existing.id, name: existing.name };
      else {
        const key = catalog ? `cat:${catalog.name}` : `dom:${reg}`;
        if (!newProviders.has(key))
          newProviders.set(key, {
            kind: "new",
            key,
            name: catalog?.name ?? nameFromDomain(host),
            website: catalog?.website ?? `https://${reg}`,
            loginUrl: catalog?.loginUrl ?? "",
            categoryName: catalog?.category ?? "",
          });
        provider = newProviders.get(key)!;
      }
    }
    const login = r.username.trim();
    const loginEmail = EMAIL_RE.test(login) ? login : "";
    const username = loginEmail ? "" : login;
    const providerName = provider.kind === "none" ? r.title || host || "Unbekannt" : provider.name;
    const existingProv = provider.kind === "existing" ? ctx.providers.find((p) => p.id === provider.id) : undefined;
    const categoryId =
      existingProv?.categoryId ??
      (provider.kind === "new" && provider.categoryName ? catByName.get(provider.categoryName.toLowerCase()) ?? null : null);

    // Duplikat: gleicher Anbieter (oder Name) + gleicher Login
    const lc = login.toLowerCase();
    const dup = ctx.accounts.find(
      (a) =>
        (provider.kind === "existing" ? a.providerId === provider.id : a.name.toLowerCase().includes(providerName.toLowerCase())) &&
        lc && (a.loginEmail.toLowerCase() === lc || a.username.toLowerCase() === lc),
    );
    const sig = `${providerName.toLowerCase()}|${lc}`;
    const dupInFile = seen.has(sig);
    seen.add(sig);

    let action: PlanRow["action"] = "create";
    let reason: string | undefined;
    if (isApp) {
      action = "skip";
      reason = "App-Eintrag (android://)";
    } else if (dupInFile) {
      action = "skip";
      reason = "Doppelt in der Datei";
    } else if (dup) {
      if (r.password && !dup.hasSecret) {
        action = "addSecret";
        reason = "Existiert – Passwort wird ergänzt";
      } else {
        action = "skip";
        reason = "Existiert bereits";
      }
    }
    return {
      key: `r${r.index}`,
      include: action !== "skip",
      action,
      reason,
      name: ctx.personName ? `${providerName} – ${ctx.personName}` : providerName,
      provider,
      categoryId,
      loginEmail,
      username,
      loginUrl: provider.kind === "none" && host ? `https://${host}` : "",
      password: r.password,
      totp: r.totp,
      note: r.note,
      personId: ctx.personId,
      duplicateOf: dup?.id ?? null,
    };
  });

  // Mehrere Accounts beim selben Anbieter: Namen eindeutig machen
  const counts = new Map<string, number>();
  for (const r of rows) if (r.action === "create") counts.set(r.name, (counts.get(r.name) ?? 0) + 1);
  for (const r of rows) if (r.action === "create" && (counts.get(r.name) ?? 0) > 1) r.name = `${r.name} (${r.loginEmail || r.username || r.key})`;
  return rows;
}
