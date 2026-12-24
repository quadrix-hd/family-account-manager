"use server";

import { guarded } from "./_util";
import { createRow, deleteRows, getSnapshot, updateRow, uploadImage, type FieldPatch } from "@/lib/baserow/repository";
import { categorySchema, fieldErrors, formToObject, personSchema, providerSchema } from "@/lib/domain/validation";
import type { ActionResult } from "@/lib/types";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import type { Messages } from "@/lib/i18n/dictionary";

const rowId = (v: unknown) => z.number().int().positive().parse(v);

const MAX_IMAGE = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];

async function handleImage(fd: FormData, field: string, t: Messages): Promise<{ name: string }[] | null | undefined> {
  if (fd.get(`${field}__remove`) === "1") return [];
  const f = fd.get(field);
  if (!(f instanceof File) || f.size === 0) return undefined;
  if (f.size > MAX_IMAGE) throw new Error(t.errors.image.tooLarge);
  if (!IMAGE_TYPES.includes(f.type)) throw new Error(t.errors.image.wrongType);
  try {
    return [await uploadImage(f)];
  } catch {
    throw new Error(t.errors.image.uploadFailed);
  }
}

// ------------------------------------------------------------------ Persons
export async function savePerson(id: number | null, _prev: unknown, fd: FormData): Promise<ActionResult<{ id: number }>> {
  return guarded(async () => {
    const t = await getT();
    if (id !== null) rowId(id);
    const parsed = personSchema.safeParse(formToObject(fd));
    if (!parsed.success) return { ok: false, error: t.errors.checkInput, fieldErrors: fieldErrors(parsed.error, t) };
    const emails = parsed.data.emails
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .join("\n");
    const patch: FieldPatch = { ...parsed.data, emails };
    const avatar = await handleImage(fd, "avatar", t);
    if (avatar !== undefined) patch.avatar = avatar;
    if (id) {
      await updateRow("persons", id, patch);
      return { ok: true, data: { id }, message: t.errors.actions.personSaved };
    }
    return { ok: true, data: { id: await createRow("persons", patch) }, message: t.errors.actions.personCreated };
  });
}

export async function deletePerson(id: number): Promise<ActionResult> {
  return guarded(async () => {
    const t = await getT();
    rowId(id);
    await deleteRows("persons", [id]);
    return { ok: true, message: t.errors.actions.personDeleted };
  });
}

// --------------------------------------------------------------- Categories
export async function saveCategory(id: number | null, _prev: unknown, fd: FormData): Promise<ActionResult<{ id: number }>> {
  return guarded(async () => {
    const t = await getT();
    if (id !== null) rowId(id);
    const parsed = categorySchema.safeParse(formToObject(fd));
    if (!parsed.success) return { ok: false, error: t.errors.checkInput, fieldErrors: fieldErrors(parsed.error, t) };
    const dup = (await getSnapshot()).categories.find(
      (c) => c.name.toLowerCase() === parsed.data.name.toLowerCase() && c.id !== id,
    );
    if (dup) return { ok: false, error: t.errors.categoryExists, fieldErrors: { name: [t.errors.validation.nameTaken] } };
    if (id) {
      await updateRow("categories", id, parsed.data);
      return { ok: true, data: { id }, message: t.errors.actions.categorySaved };
    }
    return { ok: true, data: { id: await createRow("categories", parsed.data) }, message: t.errors.actions.categoryCreated };
  });
}

export async function deleteCategory(id: number): Promise<ActionResult> {
  return guarded(async () => {
    const t = await getT();
    rowId(id);
    await deleteRows("categories", [id]);
    return { ok: true, message: t.errors.actions.categoryDeleted };
  });
}

// ---------------------------------------------------------------- Providers
export async function saveProvider(id: number | null, _prev: unknown, fd: FormData): Promise<ActionResult<{ id: number }>> {
  return guarded(async () => {
    const t = await getT();
    if (id !== null) rowId(id);
    const parsed = providerSchema.safeParse(formToObject(fd));
    if (!parsed.success) return { ok: false, error: t.errors.checkInput, fieldErrors: fieldErrors(parsed.error, t) };
    const patch: FieldPatch = { ...parsed.data };
    const logo = await handleImage(fd, "logo", t);
    if (logo !== undefined) patch.logo = logo;
    if (id) {
      await updateRow("providers", id, patch);
      return { ok: true, data: { id }, message: t.errors.actions.providerSaved };
    }
    return { ok: true, data: { id: await createRow("providers", patch) }, message: t.errors.actions.providerCreated };
  });
}

export async function deleteProvider(id: number): Promise<ActionResult> {
  return guarded(async () => {
    const t = await getT();
    rowId(id);
    await deleteRows("providers", [id]);
    return { ok: true, message: t.errors.actions.providerDeleted };
  });
}
