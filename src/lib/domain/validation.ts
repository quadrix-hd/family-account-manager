import { z } from "zod";
import { ACCOUNT_STATUS, PASSWORD_STATUS, TWO_FACTOR_STATUS } from "@/lib/options";

/** Eingabevalidierung für alle Formulare (Server Actions). */
const trimmed = (max = 500) => z.string().trim().max(max, `maximal ${max} Zeichen`);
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
    .refine((v) => v === null || values.includes(v), "Ungültiger Wert");

/** URL tolerant: "amazon.de/login" wird zu "https://amazon.de/login" */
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
  }, "Keine gültige URL");

const optionalEmail = z
  .string()
  .trim()
  .max(254)
  .optional()
  .default("")
  .refine((v) => !v || z.email().safeParse(v).success, "Keine gültige E-Mail-Adresse");

export const accountSchema = z.object({
  name: trimmed(200).min(1, "Bitte einen Namen angeben"),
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
  name: trimmed(120).min(1, "Bitte einen Namen angeben"),
  emails: optionalText(2000).refine(
    (v) =>
      v
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .every((e) => z.email().safeParse(e).success),
    "Mindestens eine E-Mail-Adresse ist ungültig",
  ),
  phone: optionalText(60).refine((v) => !v || /^[+\d\s()/.-]{3,}$/.test(v), "Ungültige Telefonnummer"),
  relation: optionalText(100),
  notes: optionalText(10000),
});

export const categorySchema = z.object({
  name: trimmed(80).min(1, "Bitte einen Namen angeben"),
  description: optionalText(2000),
  icon: optionalText(50),
  color: optionalText(30),
});

export const providerSchema = z.object({
  name: trimmed(120).min(1, "Bitte einen Namen angeben"),
  website: optionalUrl,
  loginUrl: optionalUrl,
  category: optionalId,
  description: optionalText(2000),
  notes: optionalText(10000),
});

export const idListSchema = z.array(z.coerce.number().int().positive()).min(1, "Nichts ausgewählt").max(5000, "Maximal 5000 Einträge auf einmal");

export function formToObject(fd: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$")) o[k] = v;
  return o;
}

export function fieldErrors(err: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const i of err.issues) (out[String(i.path[0])] ??= []).push(i.message);
  return out;
}
