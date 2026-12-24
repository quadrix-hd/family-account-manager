"use server";

import { z } from "zod";
import { guarded } from "./_util";
import { createRow, deleteRows, features, getSnapshot, listShares, updateRow, updateRows, updateShare, type FieldPatch } from "@/lib/baserow/repository";
import { ACCOUNT_STATUS, PASSWORD_STATUS, TWO_FACTOR_STATUS } from "@/lib/options";
import { accountSchema, fieldErrors, formToObject, idListSchema } from "@/lib/domain/validation";
import type { ActionResult } from "@/lib/types";
import { getT } from "@/lib/i18n/server";

const rowId = (v: unknown) => z.number().int().positive().parse(v);

export async function saveAccount(id: number | null, _prev: unknown, fd: FormData): Promise<ActionResult<{ id: number }>> {
  return guarded(async () => {
    const t = await getT();
    if (id !== null) rowId(id);
    const parsed = accountSchema.safeParse(formToObject(fd));
    if (!parsed.success)
      return { ok: false, error: t.errors.checkMarkedFields, fieldErrors: fieldErrors(parsed.error, t) };
    const patch: FieldPatch = { ...parsed.data };
    if (id) {
      await updateRow("accounts", id, patch);
      return { ok: true, data: { id }, message: t.errors.actions.accountSaved };
    }
    const newId = await createRow("accounts", patch);
    return { ok: true, data: { id: newId }, message: t.errors.actions.accountCreated };
  });
}

export async function duplicateAccount(id: number): Promise<ActionResult<{ id: number }>> {
  return guarded(async () => {
    const t = await getT();
    rowId(id);
    const a = (await getSnapshot()).accounts.find((x) => x.id === id);
    if (!a) return { ok: false, error: t.errors.accountNotFound };
    const newId = await createRow("accounts", {
      name: `${a.name} (${t.errors.actions.copySuffix})`,
      provider: a.provider?.id ?? null,
      person: a.person?.id ?? null,
      category: a.category?.id ?? null,
      loginUrl: a.loginUrl,
      username: a.username,
      loginEmail: a.loginEmail,
      customerNumber: "",
      // Secrets are not copied (bound to the row ID) → do not carry over the status
      passwordStatus: a.passwordStatus === "vault" ? null : a.passwordStatus,
      twoFactorStatus: a.twoFactorStatus,
      accountStatus: a.accountStatus,
      recovery: a.recovery,
      passwordManagerRef: "",
      notes: a.notes,
    });
    return { ok: true, data: { id: newId }, message: t.errors.actions.copyCreated };
  });
}

export async function setArchived(ids: number[], archived: boolean): Promise<ActionResult> {
  return guarded(async () => {
    const t = await getT();
    const list = idListSchema.parse(ids);
    await updateRows("accounts", list, { archived });
    return { ok: true, message: archived ? t.errors.actions.archived(list.length) : t.errors.actions.restored(list.length) };
  });
}

export async function deleteAccounts(ids: number[]): Promise<ActionResult> {
  return guarded(async () => {
    const t = await getT();
    const list = idListSchema.parse(ids);
    await deleteRows("accounts", list);
    // Revoke active share links of deleted accounts
    if (features().shares) {
      const affected = (await listShares()).filter((s) => s.active && s.accountRowId && list.includes(s.accountRowId));
      for (const s of affected) await updateShare(s.id, { revoked: true, ciphertext: "" });
    }
    return { ok: true, message: t.errors.actions.accountsDeleted(list.length) };
  });
}

const bulkSchema = z
  .object({
    person: z.number().int().positive().nullable().optional(),
    category: z.number().int().positive().nullable().optional(),
    provider: z.number().int().positive().nullable().optional(),
    accountStatus: z.enum(ACCOUNT_STATUS).optional(),
    passwordStatus: z.enum(PASSWORD_STATUS).optional(),
    twoFactorStatus: z.enum(TWO_FACTOR_STATUS).optional(),
  })
  .strict();

export async function bulkUpdateAccounts(ids: number[], patch: z.input<typeof bulkSchema>): Promise<ActionResult> {
  return guarded(async () => {
    const t = await getT();
    const list = idListSchema.parse(ids);
    const p = bulkSchema.parse(patch);
    if (!Object.keys(p).length) return { ok: false, error: t.errors.noChangeSelected };
    await updateRows("accounts", list, p);
    return { ok: true, message: t.errors.actions.accountsUpdated(list.length) };
  });
}
