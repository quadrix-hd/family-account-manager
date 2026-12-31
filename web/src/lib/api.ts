/**
 * Typed client for the Go API (docs/dev/v2-design.md). Every call sends the CSRF header and uses
 * same-origin cookies. Errors are thrown as ApiError with the server's language-neutral code;
 * translate them with `errorMessage(t, err)` from "@/lib/errors".
 */
import type { ApiAccount as Account, ApiCategory as Category, ApiPerson as Person, ApiProvider as Provider, ApiShare as Share, Settings, User, VaultMeta } from "./api-types";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public fields: Record<string, string> = {},
    public retryAfter?: number,
  ) {
    super(code);
  }
}

/** Called on 401 / 409 setup_required – set by the router to navigate. */
export const apiEvents = {
  onUnauthorized: () => {},
  onSetupRequired: () => {},
};

type Opts = { method?: string; body?: unknown; form?: FormData; signal?: AbortSignal; raw?: boolean; quiet401?: boolean };

export async function request<T>(path: string, opts: Opts = {}): Promise<T> {
  const headers: Record<string, string> = { "X-FAM-Request": "1", Accept: "application/json" };
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(path, { method: opts.method ?? (body ? "POST" : "GET"), headers, body, credentials: "same-origin", signal: opts.signal });
  if (!res.ok) {
    let code = "internal";
    let fields: Record<string, string> = {};
    let retryAfter: number | undefined;
    try {
      const j = await res.json();
      code = j?.error?.code ?? code;
      fields = j?.error?.fields ?? {};
      retryAfter = j?.error?.retryAfter;
    } catch {
      /* non-JSON error */
    }
    if (res.status === 401 && !opts.quiet401) apiEvents.onUnauthorized();
    if (res.status === 409 && code === "setup_required") apiEvents.onSetupRequired();
    throw new ApiError(res.status, code, fields, retryAfter);
  }
  if (opts.raw) return res as unknown as T;
  if (res.status === 204) return {} as T;
  return (await res.json()) as T;
}

const get = <T>(p: string, o?: Opts) => request<T>(p, o);
const post = <T>(p: string, body?: unknown) => request<T>(p, { method: "POST", body: body ?? {} });
const put = <T>(p: string, body: unknown) => request<T>(p, { method: "PUT", body });
const del = <T>(p: string) => request<T>(p, { method: "DELETE" });

export type AppConfig = { setupRequired: boolean; appName: string; defaultLocale: string; version: string; publicUrl: string; keyWarning?: boolean };
export type Snapshot = { accounts: Account[]; persons: Person[]; categories: Category[]; providers: Provider[]; settings: Settings };
export type SessionInfo = { id: string; createdAt: string; lastSeenAt: string; ip: string; userAgent: string; current: boolean };
export type AuditEvent = { at: string; event: string; userId?: number; ip?: string; detail?: string };
export type LoginResult = { user?: User; totpRequired?: boolean; challenge?: string };
export type ImportPayload = {
  newProviders: { key: string; name: string; website: string; loginUrl: string; categoryId: number | null }[];
  accounts: { key: string; name: string; providerId: number | null; providerKey: string | null; personId: number | null; categoryId: number | null; loginEmail: string; username: string; loginUrl: string }[];
};
export type AccountInput = Omit<Account, "id" | "secret" | "hasSecret" | "createdAt" | "updatedAt">;
export type PersonInput = Omit<Person, "id" | "avatarUrl">;
export type ProviderInput = Omit<Provider, "id" | "logoUrl">;
export type CategoryInput = Omit<Category, "id">;
export type BulkPatch = Partial<Pick<Account, "providerId" | "personId" | "categoryId" | "accountStatus" | "passwordStatus" | "twoFactorStatus" | "archived">>;

export const api = {
  config: () => get<AppConfig>("/api/config", { quiet401: true }),
  setup: (b: { token: string; username: string; password: string; appName: string; publicUrl: string; defaultLocale: string; seedCategories: boolean; locale: string }) =>
    post<{ user: User }>("/api/setup", b),

  // auth
  login: (username: string, password: string) => post<LoginResult>("/api/auth/login", { username, password }),
  loginTotp: (challenge: string, code: string) => post<{ user: User }>("/api/auth/login/totp", { challenge, code }),
  logout: () => post<object>("/api/auth/logout"),
  me: () => get<{ user: User }>("/api/auth/me", { quiet401: true }),
  changePassword: (current: string, next: string) => post<object>("/api/auth/password", { current, new: next }),
  totpSetup: (password: string) => post<{ secret: string; otpauthUrl: string }>("/api/auth/totp/setup", { password }),
  totpEnable: (code: string) => post<{ recoveryCodes: string[] }>("/api/auth/totp/enable", { code }),
  totpDisable: (password: string, code: string) => post<object>("/api/auth/totp/disable", { password, code }),
  sessions: () => get<{ sessions: SessionInfo[] }>("/api/sessions"),
  revokeSession: (id: string) => del<object>(`/api/sessions/${encodeURIComponent(id)}`),
  revokeOtherSessions: () => post<{ revoked: number }>("/api/sessions/revoke-others"),

  // data
  snapshot: () => get<Snapshot>("/api/snapshot"),
  account: (id: number) => get<{ account: Account }>(`/api/accounts/${id}`),
  createAccount: (a: AccountInput) => post<{ account: Account }>("/api/accounts", a),
  updateAccount: (id: number, a: AccountInput) => put<{ account: Account }>(`/api/accounts/${id}`, a),
  duplicateAccount: (id: number, name: string) => post<{ account: Account }>(`/api/accounts/${id}/duplicate`, { name }),
  deleteAccounts: (ids: number[]) => post<{ deleted: number; revokedShares: number }>("/api/accounts/delete", { ids }),
  bulkAccounts: (ids: number[], patch: BulkPatch) => post<{ updated: number }>("/api/accounts/bulk", { ids, patch }),
  saveSecret: (id: number, secret: string, passwordStatus?: string | null) => put<object>(`/api/accounts/${id}/secret`, { secret, passwordStatus }),

  createPerson: (p: PersonInput) => post<{ person: Person }>("/api/persons", p),
  updatePerson: (id: number, p: PersonInput) => put<{ person: Person }>(`/api/persons/${id}`, p),
  deletePerson: (id: number) => del<object>(`/api/persons/${id}`),
  createCategory: (c: CategoryInput) => post<{ category: Category }>("/api/categories", c),
  updateCategory: (id: number, c: CategoryInput) => put<{ category: Category }>(`/api/categories/${id}`, c),
  deleteCategory: (id: number) => del<object>(`/api/categories/${id}`),
  createProvider: (p: ProviderInput) => post<{ provider: Provider }>("/api/providers", p),
  updateProvider: (id: number, p: ProviderInput) => put<{ provider: Provider }>(`/api/providers/${id}`, p),
  deleteProvider: (id: number) => del<object>(`/api/providers/${id}`),
  uploadMedia: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ id: string; url: string }>("/api/media", { method: "POST", form });
  },

  importAccounts: (p: ImportPayload) => post<{ created: { key: string; id: number }[]; providers: number }>("/api/import", p),
  importSecrets: (items: { id: number; secret: string; hasPassword?: boolean }[]) => post<{ saved: number }>("/api/import/secrets", { items }),
  exportUrl: (type: "accounts" | "persons" | "providers" | "categories") => `/api/export/${type}.csv`,

  // vault
  vault: () => get<{ initialized: boolean; meta: VaultMeta | null }>("/api/vault"),
  initVault: (meta: VaultMeta) => post<object>("/api/vault", { meta }),
  /** Needs the sign-in password (re-auth) and the updatedAt of the meta the client last read (compare-and-swap). */
  updateVault: (meta: VaultMeta, password: string, previousUpdatedAt: string) => put<object>("/api/vault", { meta, password, previousUpdatedAt }),

  // shares
  shares: () => get<{ shares: Share[] }>("/api/shares"),
  createShare: (b: { label: string; accountId: number | null; ciphertext: string; passSalt: string; expiresAt: string; maxViews: number | null }) =>
    post<{ id: number; token: string }>("/api/shares", b),
  revokeShares: (ids: number[]) => post<{ revoked: number }>("/api/shares/revoke", { ids }),
  purgeShares: () => post<{ deleted: number }>("/api/shares/purge"),
  publicShare: (id: number, token: string) =>
    get<{ status: "active" | "gone"; label: string; hasPassphrase: boolean; expiresAt: string | null; remainingViews: number | null }>(
      `/api/public/share/${id}?t=${encodeURIComponent(token)}`,
      { quiet401: true },
    ),
  openPublicShare: (id: number, token: string) =>
    post<{ ciphertext: string; passSalt: string; remainingViews: number | null }>(`/api/public/share/${id}/open`, { token }),

  // settings, audit, backup, migration
  settings: () => get<Settings>("/api/settings"),
  saveSettings: (s: Settings) => put<Settings>("/api/settings", s),
  audit: (limit = 200) => get<{ events: AuditEvent[] }>(`/api/audit?limit=${limit}`),
  exportBackup: (passphrase: string, password: string) => request<Response>("/api/backup/export", { method: "POST", body: { passphrase, password }, raw: true }),
  restoreBackup: (file: File, passphrase: string, includeUsers: boolean, password: string, code?: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("passphrase", passphrase);
    form.append("includeUsers", String(includeUsers));
    form.append("password", password);
    if (code) form.append("code", code);
    return request<object>("/api/backup/restore", { method: "POST", form });
  },
  migrateBaserow: (b: { url: string; token: string; tables: Record<string, number | null>; schemaLang: "de" | "en"; replace?: boolean; setupToken?: string }) =>
    post<{ accounts: number; persons: number; categories: number; providers: number; media: number; vault: boolean }>("/api/migrate/baserow", b),
};
