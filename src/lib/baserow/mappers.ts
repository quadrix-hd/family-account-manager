import "server-only";
import { fieldName as fn, optionKey, type TableKey } from "./schema";
import type { Account, Category, FileRef, Person, Provider, Ref, Share } from "@/lib/types";

/** Rohe Baserow-Zeile mit user_field_names=true */
export type RawRow = { id: number } & Record<string, unknown>;

const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const num = (v: unknown): number | null => (typeof v === "number" ? v : v == null || v === "" ? null : Number(v) || null);
const links = (v: unknown): Ref[] =>
  Array.isArray(v) ? v.map((x: { id: number; value?: unknown }) => ({ id: x.id, name: str(x.value) })) : [];
const firstLink = (v: unknown): Ref | null => links(v)[0] ?? null;
const select = (v: unknown): string | null =>
  v && typeof v === "object" && "value" in v ? str((v as { value: unknown }).value) || null : null;
const file = (v: unknown): FileRef | null => {
  if (!Array.isArray(v) || !v.length) return null;
  const f = v[0] as { name?: string; visible_name?: string; is_image?: boolean };
  return f.name ? { name: f.name, visibleName: str(f.visible_name), isImage: !!f.is_image } : null;
};

const getter = (table: TableKey, row: RawRow) => (key: string) => {
  try {
    return row[fn(table, key)];
  } catch {
    return undefined;
  }
};

export function toAccount(row: RawRow): Account {
  const g = getter("accounts", row);
  return {
    id: row.id,
    accountId: num(g("accountId")),
    name: str(g("name")),
    provider: firstLink(g("provider")),
    loginUrl: str(g("loginUrl")),
    username: str(g("username")),
    loginEmail: str(g("loginEmail")),
    person: firstLink(g("person")),
    category: firstLink(g("category")),
    customerNumber: str(g("customerNumber")),
    passwordStatus: optionKey("accounts", "passwordStatus", select(g("passwordStatus"))),
    twoFactorStatus: optionKey("accounts", "twoFactorStatus", select(g("twoFactorStatus"))),
    accountStatus: optionKey("accounts", "accountStatus", select(g("accountStatus"))),
    recovery: str(g("recovery")),
    passwordManagerRef: str(g("passwordManagerRef")),
    secret: str(g("secret")),
    hasSecret: str(g("secret")).startsWith("v1."),
    notes: str(g("notes")),
    archived: g("archived") === true,
    createdAt: str(g("createdAt")) || null,
    updatedAt: str(g("updatedAt")) || null,
  };
}

export function toPerson(row: RawRow): Person {
  const g = getter("persons", row);
  return {
    id: row.id,
    personId: num(g("personId")),
    name: str(g("name")),
    avatar: file(g("avatar")),
    emails: str(g("emails"))
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean),
    phone: str(g("phone")),
    relation: str(g("relation")),
    notes: str(g("notes")),
    accountIds: links(g("accounts")).map((r) => r.id),
  };
}

export function toCategory(row: RawRow): Category {
  const g = getter("categories", row);
  return {
    id: row.id,
    name: str(g("name")),
    description: str(g("description")),
    icon: str(g("icon")),
    color: str(g("color")),
    accountIds: links(g("accounts")).map((r) => r.id),
    providerIds: links(g("providers")).map((r) => r.id),
  };
}

export function toProvider(row: RawRow): Provider {
  const g = getter("providers", row);
  return {
    id: row.id,
    name: str(g("name")),
    website: str(g("website")),
    loginUrl: str(g("loginUrl")),
    logo: file(g("logo")),
    description: str(g("description")),
    notes: str(g("notes")),
    category: firstLink(g("category")),
    accountIds: links(g("accounts")).map((r) => r.id),
  };
}

export function toShare(row: RawRow): Share {
  const g = getter("shares", row);
  const expiresAt = str(g("expiresAt")) || null;
  const maxViews = num(g("maxViews"));
  const views = num(g("views")) ?? 0;
  const revoked = g("revoked") === true;
  const hasCipher = str(g("ciphertext")).length > 0;
  const active =
    !revoked && hasCipher && (!expiresAt || Date.parse(expiresAt) > Date.now()) && (maxViews === null || views < maxViews);
  return {
    id: row.id,
    token: str(g("token")),
    label: str(g("label")),
    accountRowId: num(g("accountRowId")),
    hasPassphrase: !!str(g("passSalt")),
    expiresAt,
    maxViews,
    views,
    revoked,
    lastViewedAt: str(g("lastViewedAt")) || null,
    createdAt: str(g("createdAt")) || null,
    active,
  };
}
