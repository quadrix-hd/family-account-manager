/** Domänentypen – unabhängig von Baserow-Feldnamen. Werden auch im Client verwendet. */

export type Ref = { id: number; name: string };

export type FileRef = {
  /** Interner Baserow-Dateiname (für Proxy-URL) */
  name: string;
  visibleName: string;
  isImage: boolean;
};

export type Account = {
  id: number;
  accountId: number | null;
  name: string;
  provider: Ref | null;
  loginUrl: string;
  username: string;
  loginEmail: string;
  person: Ref | null;
  category: Ref | null;
  customerNumber: string;
  passwordStatus: string | null;
  twoFactorStatus: string | null;
  accountStatus: string | null;
  recovery: string;
  passwordManagerRef: string;
  /** Ende-zu-Ende-verschlüsselter Umschlag ("v1.<iv>.<ct>") – nur der Browser kann ihn öffnen */
  secret: string;
  hasSecret: boolean;
  notes: string;
  archived: boolean;
  createdAt: string | null;
  updatedAt: string | null;
};

export type Person = {
  id: number;
  personId: number | null;
  name: string;
  avatar: FileRef | null;
  emails: string[];
  phone: string;
  relation: string;
  notes: string;
  accountIds: number[];
};

export type Category = {
  id: number;
  name: string;
  description: string;
  icon: string;
  color: string;
  accountIds: number[];
  providerIds: number[];
};

export type Provider = {
  id: number;
  name: string;
  website: string;
  loginUrl: string;
  logo: FileRef | null;
  description: string;
  notes: string;
  category: Ref | null;
  accountIds: number[];
};

export type Share = {
  id: number;
  token: string;
  label: string;
  accountRowId: number | null;
  hasPassphrase: boolean;
  expiresAt: string | null;
  maxViews: number | null;
  views: number;
  revoked: boolean;
  lastViewedAt: string | null;
  createdAt: string | null;
  /** abgeleitet */
  active: boolean;
};

export type Snapshot = {
  accounts: Account[];
  persons: Person[];
  categories: Category[];
  providers: Provider[];
  loadedAt: number;
};

export type IssueKey = "loginEmail" | "username" | "password" | "owner" | "recovery" | "loginUrl";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };
