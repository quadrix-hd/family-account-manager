"use server";

import { redirect } from "next/navigation";
import { readAuthEnv } from "@/lib/env";
import { verifyPassword, safeEqual } from "@/lib/auth/password";
import { checkRateLimit, globalPenaltyMs, recordFailure, resetAttempts } from "@/lib/auth/rate-limit";
import { removeOtherSessions } from "@/lib/auth/session-store";
import { clientIp, createSession, destroySession, getSession } from "@/lib/auth/session";
import { invalidate } from "@/lib/baserow/repository";

export type LoginState = { error?: string } | undefined;

function safeNext(next: unknown): string {
  const n = typeof next === "string" ? next : "/";
  // Nur relative Pfade innerhalb der App (kein Open Redirect)
  return n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/";
}

export async function login(_prev: LoginState, fd: FormData): Promise<LoginState> {
  const auth = readAuthEnv();
  if (!auth.ok) return { error: `Login nicht konfiguriert: ${auth.issues.map((i) => i.variable).join(", ")} fehlt/ungültig.` };

  const ip = await clientIp();
  const rl = checkRateLimit(ip);
  if (!rl.allowed) return { error: `Zu viele Fehlversuche. Bitte in ${rl.retryAfterMin} Min. erneut versuchen.` };

  // Globale Drosselung: bremst verteilte Angriffe, ohne dich auszusperren
  const penalty = globalPenaltyMs();
  if (penalty) await new Promise((r) => setTimeout(r, penalty));

  const username = String(fd.get("username") ?? "").slice(0, 200);
  const password = String(fd.get("password") ?? "").slice(0, 500);
  const userOk = safeEqual(username, auth.env.ADMIN_USERNAME);
  const passOk = await verifyPassword(password, auth.env.ADMIN_PASSWORD_HASH);
  if (!userOk || !passOk) {
    recordFailure(ip);
    console.warn(`[auth] Fehlgeschlagener Login von ${ip}`);
    return { error: "Benutzername oder Passwort falsch." };
  }
  resetAttempts(ip);
  await createSession(auth.env.ADMIN_USERNAME);
  redirect(safeNext(fd.get("next")));
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

export async function logoutOtherSessions(): Promise<{ ok: boolean; count: number }> {
  const s = await getSession();
  if (!s) return { ok: false, count: 0 };
  return { ok: true, count: removeOtherSessions(s.jti) };
}

export async function clearCache() {
  if (!(await getSession())) return;
  invalidate();
}
