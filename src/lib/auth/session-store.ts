import "server-only";

/**
 * Server-side list of active sessions. A session cookie is only valid if its ID is registered
 * here → logging out really revokes the session, even if the cookie was copied.
 * Deliberately in memory: a container restart logs out all sessions (secure default).
 */
export type SessionInfo = { jti: string; createdAt: number; expiresAt: number; ip: string; userAgent: string };

const g = globalThis as unknown as { __famSessions?: Map<string, SessionInfo> };
const sessions = (g.__famSessions ??= new Map());

function prune() {
  const now = Date.now();
  for (const [k, v] of sessions) if (v.expiresAt < now) sessions.delete(k);
}

export function addSession(info: SessionInfo) {
  prune();
  sessions.set(info.jti, info);
}
export function hasSession(jti: string): boolean {
  const s = sessions.get(jti);
  return !!s && s.expiresAt > Date.now();
}
export function removeSession(jti: string) {
  sessions.delete(jti);
}
export function listSessions(): SessionInfo[] {
  prune();
  return [...sessions.values()].sort((a, b) => b.createdAt - a.createdAt);
}
export function removeOtherSessions(keep: string): number {
  let n = 0;
  for (const k of sessions.keys())
    if (k !== keep) {
      sessions.delete(k);
      n++;
    }
  return n;
}
