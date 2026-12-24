"use server";

import { z } from "zod";
import { guarded } from "./_util";
import { features, getSnapshot, getSystemValue, setSystemValue, updateRow, updateRows, updateSecrets } from "@/lib/baserow/repository";
import type { ActionResult } from "@/lib/types";
import { V } from "@/lib/domain/validation";
import { getT } from "@/lib/i18n/server";

/**
 * The server only stores encrypted data. It can decrypt neither vault metadata nor
 * account secrets – that happens exclusively in the browser.
 */
const envelope = z.string().regex(/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/, V.invalidCiphertext).max(40_000);

const metaSchema = z.object({
  v: z.literal(1),
  kdf: z.object({
    alg: z.literal("argon2id"),
    m: z.number().int().min(19456).max(262144),
    t: z.number().int().min(2).max(10),
    p: z.number().int().min(1).max(8),
    salt: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
  }),
  wrapPw: envelope,
  wrapRk: envelope,
  createdAt: z.string().max(40),
  updatedAt: z.string().max(40),
});
export type VaultMetaInput = z.infer<typeof metaSchema>;

const VAULT_KEY = "vault";

type VaultState = { enabled: boolean; meta: VaultMetaInput | null };
export async function getVaultState(): Promise<ActionResult<VaultState>> {
  return guarded<VaultState>(async () => {
    if (!features().vault) return { ok: true, data: { enabled: false, meta: null } };
    const raw = await getSystemValue(VAULT_KEY);
    return { ok: true, data: { enabled: true, meta: raw ? metaSchema.parse(JSON.parse(raw)) : null } };
  });
}

export async function initVault(meta: VaultMetaInput): Promise<ActionResult> {
  return guarded(async () => {
    const t = await getT();
    const m = metaSchema.parse(meta);
    if (await getSystemValue(VAULT_KEY)) return { ok: false, error: t.errors.vault.alreadyExists };
    await setSystemValue(VAULT_KEY, JSON.stringify(m));
    return { ok: true, message: t.errors.actions.vaultCreated };
  });
}

export async function updateVaultMeta(meta: VaultMetaInput): Promise<ActionResult> {
  return guarded(async () => {
    const t = await getT();
    const m = metaSchema.parse(meta);
    const current = await getSystemValue(VAULT_KEY);
    if (!current) return { ok: false, error: t.errors.vault.missing };
    // The vault key must not be replaced: createdAt has to stay the same
    if (JSON.parse(current).createdAt !== m.createdAt) return { ok: false, error: t.errors.vault.mismatch };
    await setSystemValue(VAULT_KEY, JSON.stringify(m));
    return { ok: true, message: t.errors.actions.vaultUpdated };
  });
}

/** Saves the encrypted envelope of an account ("" = delete) and maintains the password status. */
export async function saveAccountSecret(id: number, secret: string, hasPassword: boolean): Promise<ActionResult> {
  return guarded(async () => {
    const t = await getT();
    const rowId = z.number().int().positive().parse(id);
    const env = secret === "" ? "" : envelope.parse(secret);
    const acc = (await getSnapshot()).accounts.find((a) => a.id === rowId);
    if (!acc) return { ok: false, error: t.errors.accountNotFound };
    const patch: Record<string, string> = { secret: env };
    if (hasPassword && env && acc.passwordStatus !== "reset") patch.passwordStatus = "vault";
    if ((!hasPassword || !env) && acc.passwordStatus === "vault") patch.passwordStatus = "unknown";
    await updateRow("accounts", rowId, patch);
    return { ok: true, message: t.errors.actions.secretSaved };
  });
}

const batchSchema = z.array(z.object({ id: z.number().int().positive(), secret: envelope, hasPassword: z.boolean() })).max(2000);

export async function saveSecretsBatch(items: z.input<typeof batchSchema>): Promise<ActionResult<{ count: number }>> {
  return guarded(async () => {
    const list = batchSchema.parse(items);
    const keep = new Set((await getSnapshot()).accounts.filter((a) => a.passwordStatus === "reset").map((a) => a.id));
    const withPw = list.filter((i) => i.hasPassword && !keep.has(i.id)).map((i) => i.id);
    await updateSecrets(list.map((i) => ({ id: i.id, secret: i.secret })));
    if (withPw.length) await updateRows("accounts", withPw, { passwordStatus: "vault" });
    return { ok: true, data: { count: list.length } };
  });
}
