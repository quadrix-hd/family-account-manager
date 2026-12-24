import "server-only";

/**
 * Schutz gegen Brute-Force (In-Memory, Single-Instance):
 *  1. pro IP: 5 Fehlversuche / 15 min → gesperrt
 *  2. global: steigende Verzögerung, wenn insgesamt viele Fehlversuche auflaufen
 *     (greift auch, falls jemand IPs fälscht/rotiert) – ohne dich komplett auszusperren.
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

/** Erfolgreicher Login: Zähler der IP zurücksetzen und den vorab gezählten Versuch global zurücknehmen. */
export function recordSuccess(key: string) {
  attempts.delete(key);
  globalFails.pop();
}

/** Verzögerung in ms abhängig von den globalen Fehlversuchen der letzten 15 min (0 … 5 s). */
export function globalPenaltyMs(): number {
  const now = Date.now();
  while (globalFails.length && now - globalFails[0] > WINDOW_MS) globalFails.shift();
  const n = globalFails.length;
  return n < 10 ? 0 : Math.min(5000, (n - 9) * 250);
}

/** Generischer Zähler (z. B. für den öffentlichen Freigabe-Endpunkt) */
export function hit(key: string, max: number): boolean {
  const r = checkRateLimit(key, max);
  if (!r.allowed) return false;
  recordFailure(key);
  globalFails.pop(); // zählt nicht als Login-Fehlversuch
  return true;
}
