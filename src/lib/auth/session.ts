import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { appConfig, readAuthEnv } from "@/lib/env";
import { randomUUID } from "node:crypto";
import { SESSION_COOKIE, passwordFingerprint, signSession, verifySessionToken } from "./session-token";
import { addSession, hasSession, removeSession } from "./session-store";

/** Data Access Layer: jede Seite, Server Action und API-Route prüft die Session hier erneut. */
export const getSession = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const s = await verifySessionToken(token);
  // Zusätzlich serverseitig prüfen: widerrufene/abgemeldete Sitzungen sind ungültig
  return s && hasSession(s.jti) ? s : null;
});

export async function requireSession() {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/** Für Server Actions / Route Handler: wirft statt Redirect */
export async function assertSession() {
  const s = await getSession();
  if (!s) throw new Error("UNAUTHORIZED");
  return s;
}

async function isHttps(): Promise<boolean> {
  const h = await headers();
  return (h.get("x-forwarded-proto") ?? "").split(",")[0].trim() === "https" || (h.get("origin") ?? "").startsWith("https://");
}

export async function createSession(username: string) {
  const auth = readAuthEnv();
  if (!auth.ok) throw new Error("Auth-Konfiguration unvollständig");
  const maxAge = appConfig.sessionMaxAgeSeconds;
  const jti = randomUUID();
  const token = await signSession(
    { sub: username, pv: await passwordFingerprint(auth.env.ADMIN_PASSWORD_HASH), jti },
    auth.env.SESSION_SECRET,
    maxAge,
  );
  const h = await headers();
  addSession({
    jti,
    createdAt: Date.now(),
    expiresAt: Date.now() + maxAge * 1000,
    ip: await clientIp(),
    userAgent: (h.get("user-agent") ?? "").slice(0, 200),
  });
  const secureSetting = appConfig.cookieSecure;
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureSetting === "auto" ? await isHttps() : secureSetting,
    path: "/",
    maxAge,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const s = await verifySessionToken(jar.get(SESSION_COOKIE)?.value);
  if (s) removeSession(s.jti);
  jar.delete(SESSION_COOKIE);
}

/**
 * Client-IP für Rate-Limits. X-Forwarded-For wird von RECHTS gelesen: Jeder Proxy hängt die IP
 * seines Vorgängers hinten an, der linke Teil kann vom Client frei gefälscht werden.
 * TRUST_PROXY_HOPS = Anzahl eigener Proxys davor (Pangolin/Traefik = 1).
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const hops = appConfig.trustProxyHops;
  const chain = (h.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (hops === 0 || chain.length === 0) return "direct";
  return chain[Math.max(0, chain.length - hops)] ?? "direct";
}
