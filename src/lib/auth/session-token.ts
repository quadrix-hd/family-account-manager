import { SignJWT, jwtVerify } from "jose";

/**
 * Session token (HS256 JWT in an httpOnly cookie). Without "server-only", as proxy.ts uses it too.
 * `pv` = fingerprint of the password hash: changing the password invalidates all sessions.
 */
export const SESSION_COOKIE = "fam_session";

export type SessionPayload = { sub: string; pv: string; jti: string };

const key = (secret: string) => new TextEncoder().encode(secret);

export async function passwordFingerprint(hash: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(hash));
  return Buffer.from(d).toString("base64url").slice(0, 16);
}

export async function signSession(p: SessionPayload, secret: string, maxAgeSeconds: number) {
  return new SignJWT({ pv: p.pv })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(p.sub)
    .setJti(p.jti)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + maxAgeSeconds)
    .setAudience("family-account-manager")
    .sign(key(secret));
}

export async function verifySessionToken(token: string | undefined): Promise<SessionPayload | null> {
  const secret = process.env.SESSION_SECRET;
  const hash = process.env.ADMIN_PASSWORD_HASH;
  const user = process.env.ADMIN_USERNAME || "admin";
  if (!token || !secret || secret.length < 32 || !hash) return null;
  try {
    const { payload } = await jwtVerify(token, key(secret), { algorithms: ["HS256"], audience: "family-account-manager" });
    if (payload.sub !== user) return null;
    if (payload.pv !== (await passwordFingerprint(hash))) return null;
    if (!payload.jti) return null;
    return { sub: payload.sub, pv: String(payload.pv), jti: payload.jti };
  } catch {
    return null;
  }
}
