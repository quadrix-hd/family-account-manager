import "server-only";

/** Einfaches In-Memory-Rate-Limit für Login-Versuche (pro IP). Reicht für eine Single-Instance-App. */
const WINDOW_MS = 15 * 60_000;
const MAX_ATTEMPTS = 5;

const g = globalThis as unknown as { __famRate?: Map<string, { count: number; first: number }> };
const attempts = (g.__famRate ??= new Map());

export function checkRateLimit(ip: string): { allowed: boolean; retryAfterMin: number } {
  const now = Date.now();
  const e = attempts.get(ip);
  if (!e || now - e.first > WINDOW_MS) return { allowed: true, retryAfterMin: 0 };
  if (e.count >= MAX_ATTEMPTS) return { allowed: false, retryAfterMin: Math.ceil((WINDOW_MS - (now - e.first)) / 60_000) };
  return { allowed: true, retryAfterMin: 0 };
}

export function recordFailure(ip: string) {
  const now = Date.now();
  const e = attempts.get(ip);
  if (!e || now - e.first > WINDOW_MS) attempts.set(ip, { count: 1, first: now });
  else e.count++;
  if (attempts.size > 5000) for (const [k, v] of attempts) if (now - v.first > WINDOW_MS) attempts.delete(k);
}

export function resetAttempts(ip: string) {
  attempts.delete(ip);
}
