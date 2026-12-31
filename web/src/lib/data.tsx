/**
 * Loads /api/snapshot and turns the wire types into the hydrated UI types from ./types
 * (references resolved, counts derived), so the ported v1 components can stay as they were.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, type Snapshot as ApiSnapshot } from "./api";
import type { Settings } from "./api-types";
import type { Account, Category, Person, Provider, Ref, Snapshot } from "./types";

export function hydrate(s: ApiSnapshot): Snapshot {
  const ref = <T extends { id: number; name: string }>(list: T[], id: number | null): Ref | null => {
    if (id == null) return null;
    const x = list.find((e) => e.id === id);
    return x ? { id: x.id, name: x.name } : null;
  };
  const accounts: Account[] = s.accounts.map((a) => ({
    id: a.id,
    name: a.name,
    provider: ref(s.providers, a.providerId),
    loginUrl: a.loginUrl,
    username: a.username,
    loginEmail: a.loginEmail,
    person: ref(s.persons, a.personId),
    category: ref(s.categories, a.categoryId),
    customerNumber: a.customerNumber,
    passwordStatus: a.passwordStatus,
    twoFactorStatus: a.twoFactorStatus,
    accountStatus: a.accountStatus,
    recovery: a.recovery,
    passwordManagerRef: a.passwordManagerRef,
    secret: a.secret ?? "",
    hasSecret: a.hasSecret,
    notes: a.notes,
    archived: a.archived,
    createdAt: a.createdAt || null,
    updatedAt: a.updatedAt || null,
  }));
  const persons: Person[] = s.persons.map((p) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatar ? { id: p.avatar, url: p.avatarUrl } : null,
    emails: p.emails ?? [],
    phone: p.phone,
    relation: p.relation,
    notes: p.notes,
    accountIds: s.accounts.filter((a) => a.personId === p.id).map((a) => a.id),
  }));
  const categories: Category[] = s.categories.map((c) => ({
    ...c,
    accountIds: s.accounts.filter((a) => a.categoryId === c.id).map((a) => a.id),
    providerIds: s.providers.filter((p) => p.categoryId === c.id).map((p) => p.id),
  }));
  const providers: Provider[] = s.providers.map((p) => ({
    id: p.id,
    name: p.name,
    website: p.website,
    loginUrl: p.loginUrl,
    logo: p.logo ? { id: p.logo, url: p.logoUrl } : null,
    description: p.description,
    notes: p.notes,
    category: ref(s.categories, p.categoryId),
    accountIds: s.accounts.filter((a) => a.providerId === p.id).map((a) => a.id),
  }));
  return { accounts, persons, categories, providers, loadedAt: Date.now() };
}

type DataCtx = {
  data: Snapshot | null;
  settings: Settings | null;
  error: unknown;
  loading: boolean;
  /** Reloads the snapshot (call after every mutation). */
  refresh: () => Promise<void>;
};

const Ctx = createContext<DataCtx | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    const my = ++seq.current;
    try {
      const s = await api.snapshot();
      if (my !== seq.current) return;
      setData(hydrate(s));
      setSettings(s.settings);
      setError(null);
    } catch (e) {
      if (my === seq.current) setError(e);
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    // Initial load; state is only set after the request resolves (async), not synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);
  const value = useMemo(() => ({ data, settings, error, loading, refresh }), [data, settings, error, loading, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData(): DataCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useData must be used inside <DataProvider>");
  return c;
}
