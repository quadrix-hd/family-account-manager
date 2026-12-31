/**
 * End-to-end encryption in the browser. The server NEVER sees plaintext or keys.
 *
 *  master password ──Argon2id(salt)──▶ KEK ──AES-256-GCM──▶ decrypts the vault key (VK)
 *  recovery key ──HKDF──▶ RK ──AES-256-GCM──▶ also decrypts the VK
 *  VK ──AES-256-GCM (AAD = "account:<id>")──▶ secrets per account
 *
 * Envelope format: "v1.<iv b64u>.<ciphertext+tag b64u>"
 *
 * Errors are thrown as stable codes (ERR_*); src/components/vault/vault-provider.tsx (CRYPTO_ERRORS)
 * translates them for the UI.
 */
import { argon2id } from "hash-wasm";
import { b64u, fromB64u, randomBytes, toBase32, fromBase32, utf8 } from "./encoding";

export type KdfParams = { alg: "argon2id"; m: number; t: number; p: number; salt: string };

export type VaultMeta = {
  v: 1;
  kdf: KdfParams;
  /** VK, encrypted with the master password */
  wrapPw: string;
  /** VK, encrypted with the recovery key */
  wrapRk: string;
  createdAt: string;
  updatedAt: string;
};

export type AccountSecret = {
  password?: string;
  totp?: string;
  note?: string;
  /** Time of the last password change (ISO) */
  pwChangedAt?: string;
};

const DEFAULT_KDF = { alg: "argon2id" as const, m: 65536, t: 3, p: 1 }; // 64 MiB, OWASP-compliant

async function aesKey(raw: Uint8Array<ArrayBuffer>, usages: KeyUsage[] = ["encrypt", "decrypt"]) {
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, usages);
}

/**
 * Same bounds the server enforces for stored vault metadata (internal/httpapi validateVaultMeta).
 * Checked again here so tampered metadata can neither make the tab allocate gigabytes of memory nor
 * silently use a trivially weak KDF.
 */
function checkKdf(kdf: KdfParams) {
  const int = (n: unknown, lo: number, hi: number) => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;
  if (kdf?.alg !== "argon2id" || !int(kdf.m, 19456, 262144) || !int(kdf.t, 2, 10) || !int(kdf.p, 1, 8) ||
      typeof kdf.salt !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(kdf.salt)) {
    throw new Error("ERR_UNKNOWN_FORMAT");
  }
}

async function deriveKek(password: string, kdf: KdfParams): Promise<CryptoKey> {
  checkKdf(kdf);
  const raw = await argon2id({
    password: password.normalize("NFKC"),
    salt: fromB64u(kdf.salt),
    parallelism: kdf.p,
    iterations: kdf.t,
    memorySize: kdf.m,
    hashLength: 32,
    outputType: "binary",
  });
  const bytes = new Uint8Array(raw);
  try {
    return await aesKey(bytes);
  } finally {
    // Only the non-extractable CryptoKey survives; wipe the raw KEK bytes.
    bytes.fill(0);
    raw.fill(0);
  }
}

async function recoveryKek(recovery: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", recovery, "HKDF", false, ["deriveKey"]);
  recovery.fill(0);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: utf8.encode("fam-vault-recovery"), info: utf8.encode("v1") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function seal(key: CryptoKey, data: Uint8Array<ArrayBuffer>, aad?: string): Promise<string> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, ...(aad ? { additionalData: utf8.encode(aad) } : {}) },
    key,
    data,
  );
  return `v1.${b64u(iv)}.${b64u(new Uint8Array(ct))}`;
}

export async function open(key: CryptoKey, envelope: string, aad?: string): Promise<Uint8Array<ArrayBuffer>> {
  const [v, iv, ct] = envelope.split(".");
  if (v !== "v1" || !iv || !ct) throw new Error("ERR_UNKNOWN_FORMAT");
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64u(iv), ...(aad ? { additionalData: utf8.encode(aad) } : {}) },
    key,
    fromB64u(ct),
  );
  return new Uint8Array(pt);
}

/** Human-readable recovery key: XXXX-XXXX-… (Base32, 256 bits) */
export function formatRecoveryKey(raw: Uint8Array): string {
  return toBase32(raw).match(/.{1,4}/g)!.join("-");
}
export function parseRecoveryKey(text: string): Uint8Array<ArrayBuffer> {
  const raw = fromBase32(text);
  if (raw.length !== 32) throw new Error("ERR_INCOMPLETE_RECOVERY_KEY");
  return raw;
}

/** New vault: generates VK + recovery key */
export async function createVault(password: string) {
  const vk = randomBytes(32);
  const recovery = randomBytes(32);
  const recoveryKey = formatRecoveryKey(recovery);
  const kdf: KdfParams = { ...DEFAULT_KDF, salt: b64u(randomBytes(16)) };
  const now = new Date().toISOString();
  const meta: VaultMeta = {
    v: 1,
    kdf,
    wrapPw: await seal(await deriveKek(password, kdf), vk, "vault-key"),
    wrapRk: await seal(await recoveryKek(recovery), vk, "vault-key"), // wipes `recovery`
    createdAt: now,
    updatedAt: now,
  };
  const key = await aesKey(vk);
  vk.fill(0);
  return { meta, key, recoveryKey };
}

async function unwrapRaw(meta: VaultMeta, by: { password: string } | { recovery: string }) {
  try {
    if ("password" in by) return await open(await deriveKek(by.password, meta.kdf), meta.wrapPw, "vault-key");
    return await open(await recoveryKek(parseRecoveryKey(by.recovery)), meta.wrapRk, "vault-key");
  } catch (e) {
    if (e instanceof Error && (e.message === "ERR_INCOMPLETE_RECOVERY_KEY" || e.message === "ERR_UNKNOWN_FORMAT")) throw e;
    throw new Error("password" in by ? "ERR_WRONG_PASSWORD" : "ERR_WRONG_RECOVERY_KEY", { cause: e });
  }
}

export async function unlockVault(meta: VaultMeta, by: { password: string } | { recovery: string }): Promise<CryptoKey> {
  const raw = await unwrapRaw(meta, by);
  const key = await aesKey(raw);
  raw.fill(0);
  return key;
}

/** Change the master password (unlock the old one via password OR recovery key) */
export async function rewrapPassword(meta: VaultMeta, by: { password: string } | { recovery: string }, newPassword: string): Promise<VaultMeta> {
  const raw = await unwrapRaw(meta, by);
  const kdf: KdfParams = { ...DEFAULT_KDF, salt: b64u(randomBytes(16)) };
  const wrapPw = await seal(await deriveKek(newPassword, kdf), raw, "vault-key");
  raw.fill(0);
  return { ...meta, kdf, wrapPw, updatedAt: new Date().toISOString() };
}

/** Generate a new recovery key (the old one becomes invalid) */
export async function rewrapRecovery(meta: VaultMeta, password: string): Promise<{ meta: VaultMeta; recoveryKey: string }> {
  const raw = await unwrapRaw(meta, { password });
  const recovery = randomBytes(32);
  const recoveryKey = formatRecoveryKey(recovery);
  const wrapRk = await seal(await recoveryKek(recovery), raw, "vault-key"); // wipes `recovery`
  raw.fill(0);
  return { meta: { ...meta, wrapRk, updatedAt: new Date().toISOString() }, recoveryKey };
}

export async function encryptSecret(key: CryptoKey, accountId: number, secret: AccountSecret): Promise<string> {
  return seal(key, utf8.encode(JSON.stringify(secret)), `account:${accountId}`);
}

export async function decryptSecret(key: CryptoKey, accountId: number, envelope: string): Promise<AccountSecret> {
  const pt = await open(key, envelope, `account:${accountId}`);
  return JSON.parse(utf8.decode(pt)) as AccountSecret;
}

// ---------------------------------------------------------------- Shares ----
export type SharePayload = {
  title: string;
  provider?: string;
  loginUrl?: string;
  username?: string;
  email?: string;
  password?: string;
  totp?: string;
  note?: string;
  message?: string;
};

const SHARE_KDF = { m: 19456, t: 2, p: 1 }; // lighter, as it comes on top of the 256-bit link key

/** Derives the share key. Wipes linkKey (and the intermediate key material) after use. */
async function shareKey(linkKey: Uint8Array<ArrayBuffer>, passphrase?: string, salt?: string): Promise<CryptoKey> {
  let ikm = linkKey;
  if (passphrase && salt) {
    const pp = await argon2id({
      password: passphrase.normalize("NFKC"),
      salt: fromB64u(salt),
      parallelism: SHARE_KDF.p,
      iterations: SHARE_KDF.t,
      memorySize: SHARE_KDF.m,
      hashLength: 32,
      outputType: "binary",
    });
    ikm = new Uint8Array([...linkKey, ...pp]);
    pp.fill(0);
  }
  const base = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveKey"]);
  ikm.fill(0);
  if (ikm !== linkKey) linkKey.fill(0);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: utf8.encode("fam-share"), info: utf8.encode("v1") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptShare(payload: SharePayload, passphrase?: string) {
  const linkKey = randomBytes(32);
  const fragment = b64u(linkKey); // before shareKey(), which wipes linkKey
  const passSalt = passphrase ? b64u(randomBytes(16)) : "";
  const key = await shareKey(linkKey, passphrase, passSalt);
  const ciphertext = await seal(key, utf8.encode(JSON.stringify(payload)), "share");
  return { ciphertext, passSalt, fragment };
}

export async function decryptShare(ciphertext: string, fragment: string, passphrase?: string, passSalt?: string): Promise<SharePayload> {
  const key = await shareKey(fromB64u(fragment), passphrase, passSalt);
  const pt = await open(key, ciphertext, "share");
  return JSON.parse(utf8.decode(pt)) as SharePayload;
}

// ------------------------------------------------------ Password generator ----
export function generatePassword(length = 20, opts = { symbols: true }): string {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", opts.symbols ? "!#$%&*+-=?@_" : ""].filter(Boolean);
  const all = sets.join("");
  const pick = (chars: string) => {
    // Rejection sampling against modulo bias
    const max = 256 - (256 % chars.length);
    for (;;) {
      const b = randomBytes(1)[0];
      if (b < max) return chars[b % chars.length];
    }
  };
  const out = sets.map(pick);
  while (out.length < length) out.push(pick(all));
  // Fisher–Yates with an unbiased index (rejection sampling, like pick()).
  const below = (n: number) => {
    const max = 256 - (256 % n);
    for (;;) {
      const b = randomBytes(1)[0];
      if (b < max) return b % n;
    }
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = below(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join("");
}
