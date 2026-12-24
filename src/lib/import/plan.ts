import { findCatalogByHost, isPrivateHost, nameFromDomain, registrableDomain, type CatalogEntry } from "@/lib/catalog/providers";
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

/** Erste URL einer Zelle (Bitwarden kann mehrere, komma-/zeilengetrennt enthalten) */
function firstUrl(raw: string): string {
  return raw.trim().split(/[\s,]+/)[0] ?? "";
}

function parseUrl(raw: string): URL | null {
  const url = firstUrl(raw);
  if (!url) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`);
    return u.protocol === "http:" || u.protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

/** Login-URL ohne Query/Fragment (können Tokens enthalten), mit Port und Pfad */
function cleanUrl(u: URL): string {
  return u.origin + (u.pathname === "/" ? "" : u.pathname);
}

export function buildPlan(
  records: ImportRecord[],
  ctx: { providers: ExistingProvider[]; accounts: ExistingAccount[]; categories: CategoryOpt[]; personId: number | null; personName: string },
): PlanRow[] {
  const providerByDomain = new Map<string, ExistingProvider>();
  for (const p of ctx.providers)
    for (const u of [p.website, p.loginUrl]) {
      const h = parseUrl(u)?.host;
      if (h) providerByDomain.set(isPrivateHost(h) ? h.toLowerCase() : registrableDomain(h), p);
    }
  const providerByName = new Map(ctx.providers.map((p) => [p.name.toLowerCase(), p]));
  const catByName = new Map(ctx.categories.map((c) => [c.name.toLowerCase(), c.id]));
  const newProviders = new Map<string, Extract<ProviderRef, { kind: "new" }>>();
  const seen = new Set<string>();

  const rows = records.map((r): PlanRow => {
    const parsed = parseUrl(r.url);
    const host = parsed?.hostname ?? "";
    const isApp = /^(android|androidapp|iosapp):\/\//i.test(firstUrl(r.url));
    const priv = host ? isPrivateHost(host) : false;
    let provider: ProviderRef = { kind: "none" };
    let catalog: CatalogEntry | undefined;
    if (host && parsed) {
      // Selfhosted/IPs: voller Host inkl. Port als Schlüssel (192.168.178.1:8006 ≠ 192.168.178.20)
      const reg = priv ? parsed.host.toLowerCase() : registrableDomain(host);
      catalog = priv ? undefined : findCatalogByHost(host);
      const unknownKey = priv ? parsed.host.toLowerCase() : host.toLowerCase().replace(/^www\./, "");
      const existing =
        providerByDomain.get(reg) ??
        providerByDomain.get(unknownKey) ??
        (catalog ? providerByName.get(catalog.name.toLowerCase()) ?? providerByName.get(catalog.name.split(" / ")[0].toLowerCase()) : undefined) ??
        (priv ? undefined : providerByName.get(nameFromDomain(host).toLowerCase()));
      if (existing) provider = { kind: "existing", id: existing.id, name: existing.name };
      else {
        // Unbekannte Dienste: Subdomains getrennt halten (vault.example.de ≠ git.example.de)
        const key = catalog ? `cat:${catalog.name}` : `host:${unknownKey}`;
        const isApex = !priv && unknownKey === registrableDomain(host);
        if (!newProviders.has(key))
          newProviders.set(key, {
            kind: "new",
            key,
            name: catalog?.name ?? (isApex ? nameFromDomain(host) : unknownKey),
            website: catalog?.website ?? (priv ? parsed.origin : `https://${unknownKey}`),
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
    // Duplikat in der Datei nur bei gleichem Anbieter UND gleichem (nicht leerem) Login
    const sig = `${providerName.toLowerCase()}|${lc}`;
    const dupInFile = !!lc && seen.has(sig);
    if (lc) seen.add(sig);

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
      // Ursprüngliche Login-URL behalten (Pfad/Port), außer sie entspricht ohnehin der des Anbieters
      loginUrl: parsed && cleanUrl(parsed) !== (provider.kind === "new" ? provider.loginUrl || provider.website : "") ? cleanUrl(parsed) : "",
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
