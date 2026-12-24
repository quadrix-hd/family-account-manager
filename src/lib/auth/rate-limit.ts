import "server-only";

/**
 * Brute-force protection (in-memory, single instance):
 *  1. per IP: 5 failed attempts / 15 min → locked
 *  2. global: increasing delay when many failed attempts pile up overall
 *     (also kicks in if someone spoofs/rotates IPs) – without locking you out completely.
 */
const WINDOW_MS = 15 * 60_000;
const MAX_PER_IP = 5;

type Bucket = { count: number; first: number };
const g = globalThis as unknown as { __famRate?: Map<string, Bucket>; __famGlobal?: number[] };
const attempts = (g.__famRate ??= new Map());
const globalFails = (g.__famGlobal ??= []);

export function checkRateLimit(key: string, max = MAX_PER_IP): { allowed: boolean; retryAfterMin: number } {
  const now = Date.now();
  const e = attempts.get(key);
  if (!e || now - e.first > WINDOW_MS) return { allowed: true, retryAfterMin: 0 };
  if (e.count >= max) return { allowed: false, retryAfterMin: Math.ceil((WINDOW_MS - (now - e.first)) / 60_000) };
  return { allowed: true, retryAfterMin: 0 };
}

export function recordFailure(key: string) {
  const now = Date.now();
  const e = attempts.get(key);
  if (!e || now - e.first > WINDOW_MS) attempts.set(key, { count: 1, first: now });
  else e.count++;
  globalFails.push(now);
  while (globalFails.length && now - globalFails[0] > WINDOW_MS) globalFails.shift();
  if (attempts.size > 5000) for (const [k, v] of attempts) if (now - v.first > WINDOW_MS) attempts.delete(k);
}

export function resetAttempts(key: string) {
  attempts.delete(key);
}

/** Successful login: reset the IP counter and revert the globally pre-counted attempt. */
export function recordSuccess(key: string) {
  attempts.delete(key);
  globalFails.pop();
}

/** Delay in ms depending on the global failed attempts of the last 15 min (0 … 5 s). */
export function globalPenaltyMs(): number {
  const now = Date.now();
  while (globalFails.length && now - globalFails[0] > WINDOW_MS) globalFails.shift();
  const n = globalFails.length;
  return n < 10 ? 0 : Math.min(5000, (n - 9) * 250);
}

/** Generic counter (e.g. for the public share endpoint) */
export function hit(key: string, max: number): boolean {
  const r = checkRateLimit(key, max);
  if (!r.allowed) return false;
  recordFailure(key);
  globalFails.pop(); // does not count as a failed login attempt
  return true;
}
