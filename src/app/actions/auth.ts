"use server";

import { redirect } from "next/navigation";
import { readAuthEnv } from "@/lib/env";
import { verifyPassword, safeEqual } from "@/lib/auth/password";
import { checkRateLimit, globalPenaltyMs, recordFailure, recordSuccess } from "@/lib/auth/rate-limit";
import { removeOtherSessions } from "@/lib/auth/session-store";
import { clientIp, createSession, destroySession, getSession } from "@/lib/auth/session";
import { invalidate } from "@/lib/baserow/repository";

export type LoginState = { error?: string } | undefined;

function safeNext(next: unknown): string {
  const n = typeof next === "string" ? next : "/";
  // Nur relative Pfade innerhalb der App: keine Steuerzeichen (Tab!), keine Backslashes, kein "//"
  if (!n.startsWith("/") || n.startsWith("//") || /[\x00-\x1f\x7f\\]/.test(n)) return "/";
  try {
    const u = new URL(n, "http://app.invalid");
    return u.origin === "http://app.invalid" ? u.pathname + u.search : "/";
  } catch {
    return "/";
  }
}

// Max. 2 gleichzeitige scrypt-Prüfungen (CPU-Schutz) und je IP nur ein Login gleichzeitig
let running = 0;
const queue: (() => void)[] = [];
async function withScryptSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((r) => queue.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    queue.shift()?.();
  }
}
const inflight = new Set<string>();

export async function login(_prev: LoginState, fd: FormData): Promise<LoginState> {
  const auth = readAuthEnv();
  if (!auth.ok) return { error: `Login nicht konfiguriert: ${auth.issues.map((i) => i.variable).join(", ")} fehlt/ungültig.` };

  const ip = await clientIp();
  const rl = checkRateLimit(ip);
  if (!rl.allowed) return { error: `Zu viele Fehlversuche. Bitte in ${rl.retryAfterMin} Min. erneut versuchen.` };
  if (inflight.has(ip)) return { error: "Anmeldung läuft bereits – bitte kurz warten." };
  inflight.add(ip);
  try {
    // Versuch VOR der Prüfung zählen: parallele Anfragen können das Limit so nicht unterlaufen
    recordFailure(ip);
    return await attemptLogin(ip, fd, auth.env);
  } finally {
    inflight.delete(ip);
  }
}

async function attemptLogin(ip: string, fd: FormData, env: { ADMIN_USERNAME: string; ADMIN_PASSWORD_HASH: string }): Promise<LoginState> {

  // Globale Drosselung: bremst verteilte Angriffe, ohne dich auszusperren
  const penalty = globalPenaltyMs();
  if (penalty) await new Promise((r) => setTimeout(r, penalty));

  const username = String(fd.get("username") ?? "").slice(0, 200);
  const password = String(fd.get("password") ?? "").slice(0, 500);
  const userOk = safeEqual(username, env.ADMIN_USERNAME);
  const passOk = await withScryptSlot(() => verifyPassword(password, env.ADMIN_PASSWORD_HASH));
  if (!userOk || !passOk) {
    console.warn(`[auth] Fehlgeschlagener Login von ${ip}`);
    return { error: "Benutzername oder Passwort falsch." };
  }
  recordSuccess(ip);
  await createSession(env.ADMIN_USERNAME);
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
