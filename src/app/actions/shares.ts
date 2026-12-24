"use server";

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { guarded } from "./_util";
import { createShare, listShares, updateShare } from "@/lib/baserow/repository";
import type { ActionResult } from "@/lib/types";
import { getT } from "@/lib/i18n/server";

const createSchema = z.object({
  ciphertext: z.string().regex(/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/).max(40_000),
  passSalt: z.string().regex(/^([A-Za-z0-9_-]{16,64})?$/),
  label: z.string().trim().max(200),
  accountRowId: z.number().int().positive().nullable(),
  expiresInHours: z.number().int().min(1).max(24 * 30),
  maxViews: z.number().int().min(1).max(100).nullable(),
});

/** Creates a share. Only the browser knows the decryption key (URL fragment). */
export async function createShareLink(input: z.input<typeof createSchema>): Promise<ActionResult<{ path: string }>> {
  return guarded(async () => {
    const t = await getT();
    const d = createSchema.parse(input);
    const token = randomBytes(18).toString("base64url");
    const id = await createShare({
      token,
      label: d.label,
      accountRowId: d.accountRowId,
      ciphertext: d.ciphertext,
      passSalt: d.passSalt,
      expiresAt: new Date(Date.now() + d.expiresInHours * 3600_000).toISOString(),
      maxViews: d.maxViews,
      views: 0,
      revoked: false,
    });
    return { ok: true, data: { path: `/s/${id}-${token}` }, message: t.errors.actions.shareCreated };
  });
}

export async function revokeShares(ids: number[]): Promise<ActionResult> {
  return guarded(async () => {
    const t = await getT();
    const list = z.array(z.number().int().positive()).min(1).max(500).parse(ids);
    for (const id of list) await updateShare(id, { revoked: true, ciphertext: "" });
    return { ok: true, message: t.errors.actions.sharesRevoked(list.length) };
  });
}

/** Permanently remove ciphertexts of expired/used-up shares */
export async function purgeInactiveShares(): Promise<ActionResult<{ count: number }>> {
  return guarded(async () => {
    const t = await getT();
    const inactive = (await listShares()).filter((s) => !s.active && !s.revoked);
    for (const s of inactive) await updateShare(s.id, { ciphertext: "", revoked: true });
    return { ok: true, data: { count: inactive.length }, message: t.errors.actions.sharesPurged(inactive.length) };
  });
}
