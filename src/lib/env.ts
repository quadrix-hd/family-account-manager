import "server-only";
import { z } from "zod";

/**
 * Serverseitige Konfiguration. Wird lazy (zur Laufzeit) gelesen, damit `next build`
 * ohne Secrets funktioniert. Nichts hiervon landet im Client-Bundle (kein NEXT_PUBLIC_).
 */
const intId = z.coerce.number().int().positive();

const baserowSchema = z.object({
  BASEROW_URL: z.string().url().transform((s) => s.replace(/\/+$/, "")),
  BASEROW_API_TOKEN: z.string().min(10),
  BASEROW_ACCOUNTS_TABLE_ID: intId,
  BASEROW_PERSONS_TABLE_ID: intId,
  BASEROW_CATEGORIES_TABLE_ID: intId,
  BASEROW_PROVIDERS_TABLE_ID: intId,
});

const authSchema = z.object({
  ADMIN_USERNAME: z.string().min(1).default("admin"),
  ADMIN_PASSWORD_HASH: z.string().regex(/^scrypt:\d+:\d+:\d+:[\w-]+:[\w-]+$/, "Format scrypt:N:r:p:salt:hash erwartet"),
  SESSION_SECRET: z.string().min(32, "mindestens 32 Zeichen"),
});

export type BaserowEnv = z.infer<typeof baserowSchema>;
export type AuthEnv = z.infer<typeof authSchema>;

export type ConfigIssue = { variable: string; message: string };

function issues(err: z.ZodError): ConfigIssue[] {
  return err.issues.map((i) => ({ variable: String(i.path[0] ?? "?"), message: i.message }));
}

export function readBaserowEnv(): { ok: true; env: BaserowEnv } | { ok: false; issues: ConfigIssue[] } {
  const r = baserowSchema.safeParse(process.env);
  return r.success ? { ok: true, env: r.data } : { ok: false, issues: issues(r.error) };
}

export function readAuthEnv(): { ok: true; env: AuthEnv } | { ok: false; issues: ConfigIssue[] } {
  const r = authSchema.safeParse(process.env);
  return r.success ? { ok: true, env: r.data } : { ok: false, issues: issues(r.error) };
}

export function baserowEnv(): BaserowEnv {
  const r = readBaserowEnv();
  if (!r.ok) throw new ConfigError(r.issues);
  return r.env;
}

export class ConfigError extends Error {
  constructor(public issues: ConfigIssue[]) {
    super(`Konfiguration unvollständig: ${issues.map((i) => i.variable).join(", ")}`);
    this.name = "ConfigError";
  }
}

/** Weitere Optionen mit Defaults */
export const appConfig = {
  get sessionMaxAgeSeconds() {
    return Number(process.env.SESSION_MAX_AGE_HOURS || 12) * 3600;
  },
  /** "auto" = Secure-Cookie wenn Anfrage per HTTPS (auch hinter Reverse Proxy) kam */
  get cookieSecure(): "auto" | boolean {
    const v = (process.env.COOKIE_SECURE || "auto").toLowerCase();
    return v === "auto" ? "auto" : v === "true";
  },
  get cacheTtlMs() {
    return Number(process.env.CACHE_TTL_SECONDS ?? 30) * 1000;
  },
  /** Kommagetrennte Liste deaktivierter Vollständigkeitsprüfungen, z. B. "username,recovery" */
  get disabledChecks(): string[] {
    return (process.env.COMPLETENESS_IGNORE || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  },
  get appName() {
    return process.env.APP_NAME || "Family Accounts";
  },
};
