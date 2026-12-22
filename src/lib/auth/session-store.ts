import "server-only";

/**
 * Serverseitige Liste aktiver Sitzungen. Ein Session-Cookie ist nur gültig, wenn seine ID hier
 * eingetragen ist → Abmelden widerruft die Sitzung wirklich, auch wenn das Cookie kopiert wurde.
 * Bewusst im Speicher: Ein Container-Neustart meldet alle Sitzungen ab (sicherer Default).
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
