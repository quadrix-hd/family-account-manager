"use server";

import { guarded } from "./_util";
import { createRow, deleteRows, getSnapshot, updateRow, uploadImage, type FieldPatch } from "@/lib/baserow/repository";
import { categorySchema, fieldErrors, formToObject, personSchema, providerSchema } from "@/lib/domain/validation";
import type { ActionResult } from "@/lib/types";
import { z } from "zod";

const rowId = (v: unknown) => z.number().int().positive().parse(v);

const MAX_IMAGE = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];

async function handleImage(fd: FormData, field: string): Promise<{ name: string }[] | null | undefined> {
  if (fd.get(`${field}__remove`) === "1") return [];
  const f = fd.get(field);
  if (!(f instanceof File) || f.size === 0) return undefined;
  if (f.size > MAX_IMAGE) throw new Error("Bild ist größer als 5 MB");
  if (!IMAGE_TYPES.includes(f.type)) throw new Error("Nur PNG, JPG, WebP, GIF oder SVG erlaubt");
  try {
    return [await uploadImage(f)];
  } catch {
    throw new Error("Bild-Upload zu Baserow fehlgeschlagen. Alternativ das Bild direkt in Baserow hochladen.");
  }
}

// ---------------------------------------------------------------- Personen
export async function savePerson(id: number | null, _prev: unknown, fd: FormData): Promise<ActionResult<{ id: number }>> {
  return guarded(async () => {
    if (id !== null) rowId(id);
    const parsed = personSchema.safeParse(formToObject(fd));
    if (!parsed.success) return { ok: false, error: "Bitte Eingaben prüfen.", fieldErrors: fieldErrors(parsed.error) };
    const emails = parsed.data.emails
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .join("\n");
    const patch: FieldPatch = { ...parsed.data, emails };
    const avatar = await handleImage(fd, "avatar");
    if (avatar !== undefined) patch.avatar = avatar;
    if (id) {
      await updateRow("persons", id, patch);
      return { ok: true, data: { id }, message: "Person gespeichert" };
    }
    return { ok: true, data: { id: await createRow("persons", patch) }, message: "Person angelegt" };
  });
}

export async function deletePerson(id: number): Promise<ActionResult> {
  return guarded(async () => {
    rowId(id);
    await deleteRows("persons", [id]);
    return { ok: true, message: "Person gelöscht – zugeordnete Accounts sind jetzt ohne Inhaber" };
  });
}

// -------------------------------------------------------------- Kategorien
export async function saveCategory(id: number | null, _prev: unknown, fd: FormData): Promise<ActionResult<{ id: number }>> {
  return guarded(async () => {
    if (id !== null) rowId(id);
    const parsed = categorySchema.safeParse(formToObject(fd));
    if (!parsed.success) return { ok: false, error: "Bitte Eingaben prüfen.", fieldErrors: fieldErrors(parsed.error) };
    const dup = (await getSnapshot()).categories.find(
      (c) => c.name.toLowerCase() === parsed.data.name.toLowerCase() && c.id !== id,
    );
    if (dup) return { ok: false, error: "Kategorie existiert bereits", fieldErrors: { name: ["Name bereits vergeben"] } };
    if (id) {
      await updateRow("categories", id, parsed.data);
      return { ok: true, data: { id }, message: "Kategorie gespeichert" };
    }
    return { ok: true, data: { id: await createRow("categories", parsed.data) }, message: "Kategorie angelegt" };
  });
}

export async function deleteCategory(id: number): Promise<ActionResult> {
  return guarded(async () => {
    rowId(id);
    await deleteRows("categories", [id]);
    return { ok: true, message: "Kategorie gelöscht" };
  });
}

// ---------------------------------------------------------------- Anbieter
export async function saveProvider(id: number | null, _prev: unknown, fd: FormData): Promise<ActionResult<{ id: number }>> {
  return guarded(async () => {
    if (id !== null) rowId(id);
    const parsed = providerSchema.safeParse(formToObject(fd));
    if (!parsed.success) return { ok: false, error: "Bitte Eingaben prüfen.", fieldErrors: fieldErrors(parsed.error) };
    const patch: FieldPatch = { ...parsed.data };
    const logo = await handleImage(fd, "logo");
    if (logo !== undefined) patch.logo = logo;
    if (id) {
      await updateRow("providers", id, patch);
      return { ok: true, data: { id }, message: "Anbieter gespeichert" };
    }
    return { ok: true, data: { id: await createRow("providers", patch) }, message: "Anbieter angelegt" };
  });
}

export async function deleteProvider(id: number): Promise<ActionResult> {
  return guarded(async () => {
    rowId(id);
    await deleteRows("providers", [id]);
    return { ok: true, message: "Anbieter gelöscht" };
  });
}
