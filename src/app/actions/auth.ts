"use server";

import { redirect } from "next/navigation";
import { readAuthEnv } from "@/lib/env";
import { verifyPassword, safeEqual } from "@/lib/auth/password";
import { checkRateLimit, globalPenaltyMs, recordFailure, recordSuccess } from "@/lib/auth/rate-limit";
import { removeOtherSessions } from "@/lib/auth/session-store";
import { clientIp, createSession, destroySession, getSession } from "@/lib/auth/session";
import { invalidate } from "@/lib/baserow/repository";
import { getT } from "@/lib/i18n/server";

export type LoginState = { error?: string } | undefined;

function safeNext(next: unknown): string {
  const n = typeof next === "string" ? next : "/";
  // Only relative paths within the app: no control characters (tab!), no backslashes, no "//"
  if (!n.startsWith("/") || n.startsWith("//") || /[\x00-\x1f\x7f\\]/.test(n)) return "/";
  try {
    const u = new URL(n, "http://app.invalid");
    return u.origin === "http://app.invalid" ? u.pathname + u.search : "/";
  } catch {
    return "/";
  }
}

// Max. 2 concurrent scrypt checks (CPU protection) and only one login at a time per IP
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
  const t = await getT();
  const auth = readAuthEnv();
  if (!auth.ok) return { error: t.errors.login.notConfigured(auth.issues.map((i) => i.variable).join(", ")) };

  const ip = await clientIp();
  const rl = checkRateLimit(ip);
  if (!rl.allowed) return { error: t.errors.login.tooManyAttempts(rl.retryAfterMin) };
  if (inflight.has(ip)) return { error: t.errors.login.inProgress };
  inflight.add(ip);
  try {
    // Count the attempt BEFORE the check so parallel requests cannot bypass the limit
    recordFailure(ip);
    return await attemptLogin(ip, fd, auth.env, t.errors.login.invalidCredentials);
  } finally {
    inflight.delete(ip);
  }
}

async function attemptLogin(
  ip: string,
  fd: FormData,
  env: { ADMIN_USERNAME: string; ADMIN_PASSWORD_HASH: string },
  invalidCredentials: string,
): Promise<LoginState> {

  // Global throttling: slows down distributed attacks without locking you out
  const penalty = globalPenaltyMs();
  if (penalty) await new Promise((r) => setTimeout(r, penalty));

  const username = String(fd.get("username") ?? "").slice(0, 200);
  const password = String(fd.get("password") ?? "").slice(0, 500);
  const userOk = safeEqual(username, env.ADMIN_USERNAME);
  const passOk = await withScryptSlot(() => verifyPassword(password, env.ADMIN_PASSWORD_HASH));
  if (!userOk || !passOk) {
    console.warn(`[auth] Failed login from ${ip}`);
    return { error: invalidCredentials };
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
