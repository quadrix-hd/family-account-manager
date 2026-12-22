"use server";

import { z } from "zod";
import { guarded } from "./_util";
import { createRow, deleteRows, getSnapshot, updateRow, updateRows, type FieldPatch } from "@/lib/baserow/repository";
import { ACCOUNT_STATUS, PASSWORD_STATUS, TWO_FACTOR_STATUS } from "@/lib/baserow/schema";
import { accountSchema, fieldErrors, formToObject, idListSchema } from "@/lib/domain/validation";
import type { ActionResult } from "@/lib/types";

export async function saveAccount(id: number | null, _prev: unknown, fd: FormData): Promise<ActionResult<{ id: number }>> {
  return guarded(async () => {
    const parsed = accountSchema.safeParse(formToObject(fd));
    if (!parsed.success)
      return { ok: false, error: "Bitte die markierten Felder prüfen.", fieldErrors: fieldErrors(parsed.error) };
    const patch: FieldPatch = { ...parsed.data };
    if (id) {
      await updateRow("accounts", id, patch);
      return { ok: true, data: { id }, message: "Account gespeichert" };
    }
    const newId = await createRow("accounts", patch);
    return { ok: true, data: { id: newId }, message: "Account angelegt" };
  });
}

export async function duplicateAccount(id: number): Promise<ActionResult<{ id: number }>> {
  return guarded(async () => {
    const a = (await getSnapshot()).accounts.find((x) => x.id === id);
    if (!a) return { ok: false, error: "Account nicht gefunden" };
    const newId = await createRow("accounts", {
      name: `${a.name} (Kopie)`,
      provider: a.provider?.id ?? null,
      person: a.person?.id ?? null,
      category: a.category?.id ?? null,
      loginUrl: a.loginUrl,
      username: a.username,
      loginEmail: a.loginEmail,
      customerNumber: "",
      passwordStatus: a.passwordStatus,
      twoFactorStatus: a.twoFactorStatus,
      accountStatus: a.accountStatus,
      recovery: a.recovery,
      passwordManagerRef: "",
      notes: a.notes,
    });
    return { ok: true, data: { id: newId }, message: "Kopie erstellt" };
  });
}

export async function setArchived(ids: number[], archived: boolean): Promise<ActionResult> {
  return guarded(async () => {
    const list = idListSchema.parse(ids);
    await updateRows("accounts", list, { archived });
    return { ok: true, message: archived ? `${list.length} archiviert` : `${list.length} wiederhergestellt` };
  });
}

export async function deleteAccounts(ids: number[]): Promise<ActionResult> {
  return guarded(async () => {
    const list = idListSchema.parse(ids);
    await deleteRows("accounts", list);
    return { ok: true, message: list.length === 1 ? "Account gelöscht" : `${list.length} Accounts gelöscht` };
  });
}

const bulkSchema = z
  .object({
    person: z.number().int().positive().nullable().optional(),
    category: z.number().int().positive().nullable().optional(),
    provider: z.number().int().positive().nullable().optional(),
    accountStatus: z.enum(ACCOUNT_STATUS as [string, ...string[]]).optional(),
    passwordStatus: z.enum(PASSWORD_STATUS as [string, ...string[]]).optional(),
    twoFactorStatus: z.enum(TWO_FACTOR_STATUS as [string, ...string[]]).optional(),
  })
  .strict();

export async function bulkUpdateAccounts(ids: number[], patch: z.input<typeof bulkSchema>): Promise<ActionResult> {
  return guarded(async () => {
    const list = idListSchema.parse(ids);
    const p = bulkSchema.parse(patch);
    if (!Object.keys(p).length) return { ok: false, error: "Keine Änderung gewählt" };
    await updateRows("accounts", list, p);
    return { ok: true, message: `${list.length} Accounts aktualisiert` };
  });
}
