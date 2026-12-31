/**
 * Translates API errors (language-neutral codes from the Go server) into UI texts.
 *
 *   toast.error(errorMessage(t, err));
 *   <Field error={fieldErrors(t, err)?.name} … />
 */
import { ApiError } from "./api";
import type { Messages } from "./i18n/dictionary";

type Codes = Messages["errors"]["codes"];
type FieldCodes = Messages["errors"]["fields"];

/** Human-readable message for any thrown value (ApiError, network error, crypto error with localized message …). */
export function errorMessage(t: Messages, err: unknown): string {
  const c = t.errors.codes;
  if (err instanceof ApiError) {
    if (err.code === "rate_limited" && err.retryAfter && err.retryAfter > 0)
      return c.rateLimitedFor(Math.ceil(err.retryAfter));
    const msg = (c as Record<string, unknown>)[err.code];
    if (typeof msg === "string") return msg;
    return c.other(err.code);
  }
  // fetch() rejects with a TypeError when the server is unreachable
  if (err instanceof TypeError) return c.network;
  if (err instanceof DOMException && err.name === "AbortError") return c.network;
  if (err instanceof Error && err.message && !/^[A-Z_]+$/.test(err.message)) return err.message;
  return t.errors.unknown;
}

/** Field errors of a `validation` error, translated – shape matches the `error` prop of <Field>. */
export function fieldErrors(t: Messages, err: unknown): Record<string, string[]> | undefined {
  if (!(err instanceof ApiError) || !err.fields || !Object.keys(err.fields).length) return undefined;
  const f = t.errors.fields as Record<string, string>;
  return Object.fromEntries(Object.entries(err.fields).map(([k, code]) => [k, [f[code] ?? t.errors.fields.invalid]]));
}

/** True if the error is an ApiError with one of the given codes. */
export function isApiError(err: unknown, ...codes: (keyof Codes | string)[]): err is ApiError {
  return err instanceof ApiError && (!codes.length || codes.includes(err.code));
}

export type { Codes as ErrorCodes, FieldCodes };

/**
 * Errors of re-authenticated actions (vault password change, backup): a wrong sign-in password / 2FA code comes back
 * as `validation` with fields.password / fields.code, a stale vault as `conflict`.
 */
export function reauthMessage(t: Messages, err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "validation" && err.fields.password) return t.common.reauth.wrongPassword;
    if (err.code === "validation" && err.fields.code) return t.common.reauth.wrongCode;
    if (err.code === "conflict") return t.common.reauth.vaultConflict;
  }
  return errorMessage(t, err);
}
