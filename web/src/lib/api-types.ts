/** Wire types of the Go API (docs/dev/v2-design.md). UI components use the hydrated types in ./types. */

export type ApiAccount = {
  id: number;
  name: string;
  providerId: number | null;
  loginUrl: string;
  username: string;
  loginEmail: string;
  personId: number | null;
  categoryId: number | null;
  customerNumber: string;
  passwordStatus: string | null;
  twoFactorStatus: string | null;
  accountStatus: string | null;
  recovery: string;
  passwordManagerRef: string;
  /** only returned by GET /api/accounts/{id} */
  secret?: string;
  hasSecret: boolean;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ApiPerson = { id: number; name: string; avatar: string; avatarUrl: string; emails: string[]; phone: string; relation: string; notes: string };
export type ApiCategory = { id: number; name: string; description: string; icon: string; color: string };
export type ApiProvider = {
  id: number;
  name: string;
  website: string;
  loginUrl: string;
  logo: string;
  logoUrl: string;
  description: string;
  notes: string;
  categoryId: number | null;
};

export type Settings = {
  appName: string;
  publicUrl: string;
  defaultLocale: string;
  completenessIgnore: string[];
  autoLockMinutes: number;
};

export type User = { id: number; username: string; displayName: string; totpEnabled: boolean };

export type ApiShare = {
  id: number;
  label: string;
  accountId: number | null;
  hasPassphrase: boolean;
  expiresAt: string | null;
  maxViews: number | null;
  views: number;
  revoked: boolean;
  lastViewedAt: string | null;
  createdAt: string;
  active: boolean;
};

export type VaultMeta = {
  v: 1;
  kdf: { alg: "argon2id"; m: number; t: number; p: number; salt: string };
  wrapPw: string;
  wrapRk: string;
  createdAt: string;
  updatedAt: string;
};
