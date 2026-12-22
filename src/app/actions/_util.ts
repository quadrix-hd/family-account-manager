import "server-only";
import { revalidatePath } from "next/cache";
import { assertSession } from "@/lib/auth/session";
import { BaserowError } from "@/lib/baserow/client";
import { ConfigError } from "@/lib/env";
import { FeatureDisabledError } from "@/lib/baserow/repository";
import { ZodError } from "zod";
import type { ActionResult } from "@/lib/types";

/** Gemeinsamer Rahmen für alle Server Actions: Auth-Check + saubere Fehlerbehandlung. */
export async function guarded<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    await assertSession();
  } catch {
    return { ok: false, error: "Nicht angemeldet. Bitte neu einloggen." };
  }
  try {
    const r = await fn();
    if (r.ok) revalidatePath("/", "layout");
    return r;
  } catch (e) {
    if (e instanceof BaserowError) return { ok: false, error: e.userMessage };
    if (e instanceof ConfigError || e instanceof FeatureDisabledError) return { ok: false, error: e.message };
    if (e instanceof ZodError) return { ok: false, error: "Ungültige Eingabe: " + e.issues.map((i) => i.message).join(", ") };
    // Next.js redirect()/notFound() durchreichen
    if (e && typeof e === "object" && "digest" in e) throw e;
    console.error("[action] Fehler:", (e as Error).name, (e as Error).message?.slice(0, 200));
    return { ok: false, error: (e as Error).message || "Unbekannter Fehler" };
  }
}
