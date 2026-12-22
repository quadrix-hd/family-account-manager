import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { appConfig, readAuthEnv } from "@/lib/env";
import { SESSION_COOKIE, passwordFingerprint, signSession, verifySessionToken } from "./session-token";

/** Data Access Layer: jede Seite, Server Action und API-Route prüft die Session hier erneut. */
export const getSession = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return verifySessionToken(token);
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
  const token = await signSession(
    { sub: username, pv: await passwordFingerprint(auth.env.ADMIN_PASSWORD_HASH) },
    auth.env.SESSION_SECRET,
    maxAge,
  );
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
  (await cookies()).delete(SESSION_COOKIE);
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
}
