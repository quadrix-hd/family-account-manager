import { z } from "zod";
import { ACCOUNT_STATUS, PASSWORD_STATUS, TWO_FACTOR_STATUS } from "@/lib/options";
import type { Messages } from "@/lib/i18n/dictionary";

/**
 * Input validation for all forms (server actions).
 * Schemas carry language-neutral message codes ("code" or "code:arg"); they are turned into
 * text for the request's language with `validationMessage()` / `fieldErrors()`.
 */
export const V = {
  invalid: "invalid",
  nameRequired: "nameRequired",
  nameTaken: "nameTaken",
  invalidUrl: "invalidUrl",
  invalidEmail: "invalidEmail",
  invalidEmails: "invalidEmails",
  invalidPhone: "invalidPhone",
  nothingSelected: "nothingSelected",
  invalidCiphertext: "invalidCiphertext",
  tooLong: (max: number) => `tooLong:${max}`,
  tooMany: (max: number) => `tooMany:${max}`,
} as const;

/** Translates a validation message code; unknown messages (e.g. zod defaults) are returned unchanged. */
export function validationMessage(t: Messages, msg: string): string {
  const v = t.errors.validation;
  const [code, arg] = msg.split(":");
  switch (code) {
    case "tooLong":
      return v.tooLong(Number(arg));
    case "tooMany":
      return v.tooMany(Number(arg));
    case "invalid":
    case "nameRequired":
    case "nameTaken":
    case "invalidUrl":
    case "invalidEmail":
    case "invalidEmails":
    case "invalidPhone":
    case "nothingSelected":
    case "invalidCiphertext":
      return arg === undefined ? v[code] : msg;
    default:
      return msg;
  }
}

const trimmed = (max = 500) => z.string().trim().max(max, V.tooLong(max));
const optionalText = (max = 500) => trimmed(max).optional().default("");
const optionalId = z
  .union([z.literal(""), z.coerce.number().int().positive()])
  .optional()
  .transform((v) => (v === "" || v === undefined ? null : v));
const optionalEnum = (values: readonly string[]) =>
  z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || values.includes(v), V.invalid);

/** Lenient URL: "amazon.de/login" becomes "https://amazon.de/login" */
const optionalUrl = z
  .string()
  .trim()
  .max(2000)
  .optional()
  .default("")
  .transform((v) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v))
  .refine((v) => {
    if (!v) return true;
    try {
      const u = new URL(v);
      return ["http:", "https:"].includes(u.protocol) && u.hostname.includes(".");
    } catch {
      return false;
    }
  }, V.invalidUrl);

const optionalEmail = z
  .string()
  .trim()
  .max(254)
  .optional()
  .default("")
  .refine((v) => !v || z.email().safeParse(v).success, V.invalidEmail);

export const accountSchema = z.object({
  name: trimmed(200).min(1, V.nameRequired),
  provider: optionalId,
  person: optionalId,
  category: optionalId,
  loginUrl: optionalUrl,
  username: optionalText(200),
  loginEmail: optionalEmail,
  customerNumber: optionalText(200),
  passwordStatus: optionalEnum(PASSWORD_STATUS),
  twoFactorStatus: optionalEnum(TWO_FACTOR_STATUS),
  accountStatus: optionalEnum(ACCOUNT_STATUS),
  recovery: optionalText(5000),
  passwordManagerRef: optionalText(500),
  notes: optionalText(10000),
});
export type AccountInput = z.infer<typeof accountSchema>;

export const personSchema = z.object({
  name: trimmed(120).min(1, V.nameRequired),
  emails: optionalText(2000).refine(
    (v) =>
      v
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .every((e) => z.email().safeParse(e).success),
    V.invalidEmails,
  ),
  phone: optionalText(60).refine((v) => !v || /^[+\d\s()/.-]{3,}$/.test(v), V.invalidPhone),
  relation: optionalText(100),
  notes: optionalText(10000),
});

export const categorySchema = z.object({
  name: trimmed(80).min(1, V.nameRequired),
  description: optionalText(2000),
  icon: optionalText(50),
  color: optionalText(30),
});

export const providerSchema = z.object({
  name: trimmed(120).min(1, V.nameRequired),
  website: optionalUrl,
  loginUrl: optionalUrl,
  category: optionalId,
  description: optionalText(2000),
  notes: optionalText(10000),
});

export const idListSchema = z.array(z.coerce.number().int().positive()).min(1, V.nothingSelected).max(5000, V.tooMany(5000));

export function formToObject(fd: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$")) o[k] = v;
  return o;
}

/** Field errors for a form, translated into the request's language. */
export function fieldErrors(err: z.ZodError, t: Messages): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const i of err.issues) (out[String(i.path[0])] ??= []).push(validationMessage(t, i.message));
  return out;
}
