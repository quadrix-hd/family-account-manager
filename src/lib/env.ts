import "server-only";
import { z } from "zod";
import { dictionaries, type Messages } from "@/lib/i18n/dictionary";

/**
 * Server-side configuration. Read lazily (at runtime) so that `next build` works
 * without secrets. Nothing here ends up in the client bundle (no NEXT_PUBLIC_).
 */
const intId = z.coerce.number().int().positive();

const baserowSchema = z.object({
  BASEROW_URL: z.string().url().transform((s) => s.replace(/\/+$/, "")),
  BASEROW_API_TOKEN: z.string().min(10),
  BASEROW_ACCOUNTS_TABLE_ID: intId,
  BASEROW_PERSONS_TABLE_ID: intId,
  BASEROW_CATEGORIES_TABLE_ID: intId,
  BASEROW_PROVIDERS_TABLE_ID: intId,
  // Optional (since v1.1): vault metadata and share links
  BASEROW_SHARES_TABLE_ID: z.union([z.literal(""), intId]).optional().transform((v) => (v ? v : undefined)),
  BASEROW_SYSTEM_TABLE_ID: z.union([z.literal(""), intId]).optional().transform((v) => (v ? v : undefined)),
});

const authSchema = z.object({
  ADMIN_USERNAME: z.string().min(1).default("admin"),
  ADMIN_PASSWORD_HASH: z.string().regex(/^scrypt:\d+:\d+:\d+:[\w-]+:[\w-]+$/, "scryptFormat"),
  SESSION_SECRET: z.string().min(32, "min32"),
});

export type BaserowEnv = z.infer<typeof baserowSchema>;
export type AuthEnv = z.infer<typeof authSchema>;

/**
 * `code` is set for our own checks (translate with `configIssueText`); `message` is the German
 * text for those (backwards compatible) or the raw zod message otherwise.
 */
export type ConfigIssueCode = "scryptFormat" | "min32";
export type ConfigIssue = { variable: string; message: string; code?: ConfigIssueCode };

const ISSUE_CODES: readonly string[] = ["scryptFormat", "min32"] satisfies ConfigIssueCode[];

function issues(err: z.ZodError): ConfigIssue[] {
  return err.issues.map((i) => {
    const variable = String(i.path[0] ?? "?");
    if (ISSUE_CODES.includes(i.message)) {
      const code = i.message as ConfigIssueCode;
      return { variable, code, message: dictionaries.de.errors.config[code] };
    }
    return { variable, message: i.message };
  });
}

/** Text of a configuration issue in the language of `t`. */
export function configIssueText(t: Messages, issue: ConfigIssue): string {
  return issue.code ? t.errors.config[issue.code] : issue.message;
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
    super(dictionaries.de.errors.config.incomplete(issues.map((i) => i.variable).join(", ")));
    this.name = "ConfigError";
  }

  /** Message in the language of `t` (the default `message` is German). */
  messageFor(t: Messages): string {
    return t.errors.config.incomplete(this.issues.map((i) => i.variable).join(", "));
  }
}

/** Further options with defaults */
export const appConfig = {
  get sessionMaxAgeSeconds() {
    return Number(process.env.SESSION_MAX_AGE_HOURS || 12) * 3600;
  },
  /** "auto" = Secure cookie if the request came via HTTPS (also behind a reverse proxy) */
  get cookieSecure(): "auto" | boolean {
    const v = (process.env.COOKIE_SECURE || "auto").toLowerCase();
    return v === "auto" ? "auto" : v === "true";
  },
  get cacheTtlMs() {
    return Number(process.env.CACHE_TTL_SECONDS ?? 30) * 1000;
  },
  /** Comma-separated list of disabled completeness checks, e.g. "recovery,loginUrl" */
  get disabledChecks(): string[] {
    return (process.env.COMPLETENESS_IGNORE || "")
      .split(",")
      .map((s) => s.trim())
      // up to 1.1: separate checks for email and username → now combined as "login"
      .map((s) => (s === "email" || s === "username" ? "login" : s))
      .filter(Boolean);
  },
  /**
   * Number of trusted reverse proxies in front of the app. The client IP is read from the RIGHT
   * of X-Forwarded-For (the left part can be forged by the client).
   * Pangolin/Traefik, Caddy, NPM directly in front = 1. No proxy = 0.
   */
  get trustProxyHops() {
    const n = Number(process.env.TRUST_PROXY_HOPS ?? 1);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 1;
  },
  /** Public base URL (for share links). Empty = derive from the request. */
  get publicUrl() {
    return (process.env.PUBLIC_URL || "").replace(/\/+$/, "");
  },
  get appName() {
    return process.env.APP_NAME || "Family Accounts";
  },
};
