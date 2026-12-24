"use server";

import { z } from "zod";
import { guarded } from "./_util";
import { createRows } from "@/lib/baserow/repository";
import type { ActionResult } from "@/lib/types";
import { getT } from "@/lib/i18n/server";

/** Import WITHOUT secrets: passwords are encrypted in the browser afterwards and saved separately. */
const url = z.string().trim().max(2000).transform((v) => {
  if (!v) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : "";
  } catch {
    return "";
  }
});
const schema = z.object({
  newProviders: z
    .array(z.object({ key: z.string().max(200), name: z.string().trim().min(1).max(120), website: url, loginUrl: url, categoryId: z.number().int().positive().nullable() }))
    .max(1000),
  accounts: z
    .array(
      z.object({
        key: z.string().max(50),
        name: z.string().trim().min(1).max(200),
        providerId: z.number().int().positive().nullable(),
        providerKey: z.string().max(200).nullable(),
        personId: z.number().int().positive().nullable(),
        categoryId: z.number().int().positive().nullable(),
        loginEmail: z.string().trim().max(254).refine((v) => !v || z.email().safeParse(v).success),
        username: z.string().trim().max(200),
        loginUrl: url,
      }),
    )
    .max(2000),
});

export async function importAccounts(input: z.input<typeof schema>): Promise<ActionResult<{ created: { key: string; id: number }[]; providers: number }>> {
  return guarded(async () => {
    const t = await getT();
    const d = schema.parse(input);
    const provIds = await createRows(
      "providers",
      d.newProviders.map((p) => ({ name: p.name, website: p.website, loginUrl: p.loginUrl, category: p.categoryId })),
    );
    const provByKey = new Map(d.newProviders.map((p, i) => [p.key, provIds[i]]));
    const ids = await createRows(
      "accounts",
      d.accounts.map((a) => ({
        name: a.name,
        provider: a.providerId ?? (a.providerKey ? provByKey.get(a.providerKey) ?? null : null),
        person: a.personId,
        category: a.categoryId,
        loginEmail: a.loginEmail,
        username: a.username,
        loginUrl: a.loginUrl,
        accountStatus: "active",
      })),
    );
    return {
      ok: true,
      data: { created: d.accounts.map((a, i) => ({ key: a.key, id: ids[i] })), providers: provIds.length },
      message: t.errors.actions.imported(ids.length, provIds.length),
    };
  });
}
