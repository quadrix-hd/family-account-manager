import "server-only";
import { baserow, type BaserowField } from "./client";
import { toAccount, toCategory, toPerson, toProvider, toShare, type RawRow } from "./mappers";
import { fieldName, optionValues, type TableKey } from "./schema";
import { appConfig, baserowEnv } from "@/lib/env";
import type { Share, Snapshot } from "@/lib/types";
import { dictionaries, type Messages } from "@/lib/i18n/dictionary";

/**
 * Repository: the only place that reads/writes Baserow data.
 *
 * Family data sets are small (hundreds to a few thousand rows). So we load all four tables
 * together, keep them in memory briefly (CACHE_TTL_SECONDS, default 30 s) and filter/search
 * in memory on the server. Every write invalidates the cache.
 * Result: fast search even with many accounts, few API calls.
 */

type Cache = {
  snapshot?: Snapshot;
  inflight?: Promise<Snapshot>;
  fields: Partial<Record<TableKey, { at: number; fields: BaserowField[] }>>;
  generation: number;
};
const g = globalThis as unknown as { __famCache?: Cache };
const cache: Cache = (g.__famCache ??= { fields: {}, generation: 0 });

export class FeatureDisabledError extends Error {
  constructor(public feature: "shares" | "vault") {
    super(FeatureDisabledError.text(dictionaries.de, feature));
    this.name = "FeatureDisabledError";
  }

  private static text(t: Messages, feature: "shares" | "vault"): string {
    return t.errors.feature.disabled(t.errors.feature[feature]);
  }

  /** Message in the language of `t` (the default `message` is German). */
  messageFor(t: Messages): string {
    return FeatureDisabledError.text(t, this.feature);
  }
}

export function features() {
  const env = baserowEnv();
  return { vault: !!env.BASEROW_SYSTEM_TABLE_ID, shares: !!env.BASEROW_SYSTEM_TABLE_ID && !!env.BASEROW_SHARES_TABLE_ID };
}

export function tableId(t: TableKey): number {
  const env = baserowEnv();
  const id = {
    accounts: env.BASEROW_ACCOUNTS_TABLE_ID,
    persons: env.BASEROW_PERSONS_TABLE_ID,
    categories: env.BASEROW_CATEGORIES_TABLE_ID,
    providers: env.BASEROW_PROVIDERS_TABLE_ID,
    shares: env.BASEROW_SHARES_TABLE_ID,
    system: env.BASEROW_SYSTEM_TABLE_ID,
  }[t];
  if (!id) throw new FeatureDisabledError(t === "shares" ? "shares" : "vault");
  return id;
}

async function load(): Promise<Snapshot> {
  const [a, p, c, pr] = await Promise.all([
    baserow.listAllRows<RawRow>(tableId("accounts")),
    baserow.listAllRows<RawRow>(tableId("persons")),
    baserow.listAllRows<RawRow>(tableId("categories")),
    baserow.listAllRows<RawRow>(tableId("providers")),
  ]);
  const byName = <T extends { name: string }>(x: T, y: T) => x.name.localeCompare(y.name, "de");
  return {
    accounts: a.map(toAccount),
    persons: p.map(toPerson).sort(byName),
    categories: c.map(toCategory).sort(byName),
    providers: pr.map(toProvider).sort(byName),
    loadedAt: Date.now(),
  };
}

export async function getSnapshot(): Promise<Snapshot> {
  const s = cache.snapshot;
  if (s && Date.now() - s.loadedAt < appConfig.cacheTtlMs) return s;
  if (cache.inflight) return cache.inflight;
  const gen = cache.generation;
  cache.inflight = load()
    .then((snap) => {
      if (gen === cache.generation) cache.snapshot = snap;
      return snap;
    })
    .finally(() => {
      cache.inflight = undefined;
    });
  return cache.inflight;
}

export function invalidate() {
  cache.generation++;
  cache.snapshot = undefined;
  cache.inflight = undefined;
}

export async function getFields(t: TableKey, force = false): Promise<BaserowField[]> {
  const hit = cache.fields[t];
  if (!force && hit && Date.now() - hit.at < 5 * 60_000) return hit.fields;
  const fields = await baserow.listFields(tableId(t));
  cache.fields[t] = { at: Date.now(), fields };
  return fields;
}

/** Converts an option key (e.g. "vault") into the Baserow option ID – matches the German or English value. */
async function selectId(t: TableKey, key: string, value: string | null | undefined): Promise<number | null> {
  if (!value) return null;
  const name = fieldName(t, key);
  const candidates = optionValues(t, key, value).map((v) => v.toLowerCase());
  const find = (fields: BaserowField[]) => {
    const opts = fields.find((f) => f.name === name)?.select_options ?? [];
    for (const c of candidates) {
      const o = opts.find((x) => x.value.trim().toLowerCase() === c);
      if (o) return o;
    }
    return undefined;
  };
  const opt = find(await getFields(t)) ?? find(await getFields(t, true));
  if (!opt) throw new Error(`Option "${value}" does not exist in field "${name}".`);
  return opt.id;
}

// ------------------------------------------------------------- Writes ----

/** Generic payload builder: app keys → Baserow field names, incl. type conversion. */
export type FieldPatch = Record<string, string | number | boolean | null | number[] | { name: string }[] | undefined>;

const SELECT_KEYS: Partial<Record<TableKey, string[]>> = {
  accounts: ["passwordStatus", "twoFactorStatus", "accountStatus"],
};
const LINK_KEYS: Partial<Record<TableKey, string[]>> = {
  accounts: ["provider", "person", "category"],
  providers: ["category"],
};

async function toPayload(t: TableKey, patch: FieldPatch): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const name = fieldName(t, key);
    if (SELECT_KEYS[t]?.includes(key)) out[name] = await selectId(t, key, value as string | null);
    else if (LINK_KEYS[t]?.includes(key))
      out[name] = value == null ? [] : Array.isArray(value) ? value : [Number(value)];
    else out[name] = value;
  }
  return out;
}

export async function createRow(t: TableKey, patch: FieldPatch): Promise<number> {
  const row = await baserow.createRow<RawRow>(tableId(t), await toPayload(t, patch));
  invalidate();
  return row.id;
}

export async function createRows(t: TableKey, patches: FieldPatch[]): Promise<number[]> {
  if (!patches.length) return [];
  const payloads = await Promise.all(patches.map((p) => toPayload(t, p)));
  try {
    return await baserow.batchCreate(tableId(t), payloads);
  } finally {
    invalidate(); // discard the cache even on partial failures (e.g. after the first block of 200)
  }
}

export async function updateRow(t: TableKey, id: number, patch: FieldPatch): Promise<void> {
  await baserow.updateRow(tableId(t), id, await toPayload(t, patch));
  invalidate();
}

export async function updateRows(t: TableKey, ids: number[], patch: FieldPatch): Promise<void> {
  if (!ids.length) return;
  const payload = await toPayload(t, patch);
  try {
    await baserow.batchUpdate(tableId(t), ids.map((id) => ({ id, ...payload })));
  } finally {
    invalidate();
  }
}

export async function deleteRows(t: TableKey, ids: number[]): Promise<void> {
  if (!ids.length) return;
  try {
    if (ids.length === 1) await baserow.deleteRow(tableId(t), ids[0]);
    else await baserow.batchDelete(tableId(t), ids);
  } finally {
    invalidate();
  }
}

export async function uploadImage(file: File): Promise<{ name: string }> {
  const r = await baserow.uploadFile(file);
  return { name: r.name };
}

// ------------------------------------------------------------- System ----
/** Key/value store in the "System" table (e.g. encrypted vault metadata). */
async function systemRows() {
  return baserow.listAllRows<RawRow>(tableId("system"));
}

export async function getSystemValue(key: string): Promise<string | null> {
  const k = fieldName("system", "key");
  const row = (await systemRows()).find((r) => r[k] === key);
  return row ? String(row[fieldName("system", "value")] ?? "") : null;
}

export async function setSystemValue(key: string, value: string): Promise<void> {
  const k = fieldName("system", "key");
  const v = fieldName("system", "value");
  const row = (await systemRows()).find((r) => r[k] === key);
  if (row) await baserow.updateRow(tableId("system"), row.id, { [v]: value });
  else await baserow.createRow(tableId("system"), { [k]: key, [v]: value });
}

// ------------------------------------------------------------- Shares ----
export async function listShares(): Promise<Share[]> {
  const rows = await baserow.listAllRows<RawRow>(tableId("shares"));
  return rows.map(toShare).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

/** Raw row incl. ciphertext (only for the open endpoint) */
export async function getShareRaw(id: number): Promise<{ share: Share; ciphertext: string; passSalt: string } | null> {
  try {
    const row = await baserow.getRow<RawRow>(tableId("shares"), id);
    return {
      share: toShare(row),
      ciphertext: String(row[fieldName("shares", "ciphertext")] ?? ""),
      passSalt: String(row[fieldName("shares", "passSalt")] ?? ""),
    };
  } catch (e) {
    if ((e as { status?: number }).status === 404) return null;
    throw e;
  }
}

export async function updateShare(id: number, patch: FieldPatch) {
  await baserow.updateRow(tableId("shares"), id, await toPayload("shares", patch));
}

export async function createShare(patch: FieldPatch): Promise<number> {
  const row = await baserow.createRow<RawRow>(tableId("shares"), await toPayload("shares", patch));
  return row.id;
}

/** Save different encrypted envelopes per account in one go */
export async function updateSecrets(items: { id: number; secret: string }[]) {
  const f = fieldName("accounts", "secret");
  try {
    await baserow.batchUpdate(tableId("accounts"), items.map((i) => ({ id: i.id, [f]: i.secret })));
  } finally {
    invalidate();
  }
}
