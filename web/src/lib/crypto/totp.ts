"use client";
/** TOTP (RFC 6238) in the browser – accepts a Base32 secret or an otpauth:// URI */
import { fromBase32 } from "./encoding";

export type TotpConfig = { secret: Uint8Array<ArrayBuffer>; digits: number; period: number; algorithm: "SHA-1" | "SHA-256" | "SHA-512"; issuer?: string; label?: string };

export function parseTotp(input: string): TotpConfig {
  const s = input.trim();
  if (s.toLowerCase().startsWith("otpauth://")) {
    const u = new URL(s);
    const algo = (u.searchParams.get("algorithm") ?? "SHA1").toUpperCase().replace("SHA", "SHA-") as TotpConfig["algorithm"];
    return {
      secret: fromBase32(u.searchParams.get("secret") ?? ""),
      digits: Math.min(10, Math.max(6, Number(u.searchParams.get("digits")) || 6)),
      period: Math.min(300, Math.max(15, Number(u.searchParams.get("period")) || 30)),
      algorithm: ["SHA-1", "SHA-256", "SHA-512"].includes(algo) ? algo : "SHA-1",
      issuer: u.searchParams.get("issuer") ?? undefined,
      label: decodeURIComponent(u.pathname.replace(/^\/+totp\//i, "").replace(/^\/+/, "")),
    };
  }
  return { secret: fromBase32(s), digits: 6, period: 30, algorithm: "SHA-1" };
}

export function isValidTotp(input: string): boolean {
  try {
    return parseTotp(input).secret.length >= 10;
  } catch {
    return false;
  }
}

export async function totpCode(cfg: TotpConfig, at = Date.now()): Promise<{ code: string; remaining: number }> {
  const counter = Math.floor(at / 1000 / cfg.period);
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);
  const key = await crypto.subtle.importKey("raw", cfg.secret, { name: "HMAC", hash: cfg.algorithm }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, buf));
  const off = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[off] & 0x7f) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  const code = String(bin % 10 ** cfg.digits).padStart(cfg.digits, "0");
  return { code, remaining: cfg.period - (Math.floor(at / 1000) % cfg.period) };
}
