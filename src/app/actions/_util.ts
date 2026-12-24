import "server-only";
import { revalidatePath } from "next/cache";
import { assertSession } from "@/lib/auth/session";
import { BaserowError } from "@/lib/baserow/client";
import { ConfigError } from "@/lib/env";
import { FeatureDisabledError } from "@/lib/baserow/repository";
import { validationMessage } from "@/lib/domain/validation";
import { getT } from "@/lib/i18n/server";
import { ZodError } from "zod";
import type { ActionResult } from "@/lib/types";

/** Common frame for all server actions: auth check + clean error handling (messages in the request's language). */
export async function guarded<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const t = await getT();
  try {
    await assertSession();
  } catch {
    return { ok: false, error: t.errors.notSignedIn };
  }
  try {
    const r = await fn();
    if (r.ok) revalidatePath("/", "layout");
    return r;
  } catch (e) {
    if (e instanceof BaserowError) return { ok: false, error: e.userMessageFor(t) };
    if (e instanceof ConfigError || e instanceof FeatureDisabledError) return { ok: false, error: e.messageFor(t) };
    if (e instanceof ZodError)
      return { ok: false, error: t.errors.invalidInput(e.issues.map((i) => validationMessage(t, i.message)).join(", ")) };
    // Pass through Next.js redirect()/notFound()
    if (e && typeof e === "object" && "digest" in e) throw e;
    console.error("[action] error:", (e as Error).name, (e as Error).message?.slice(0, 200));
    return { ok: false, error: (e as Error).message || t.errors.unknown };
  }
}
