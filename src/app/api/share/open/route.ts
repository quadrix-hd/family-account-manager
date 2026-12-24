import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { hit } from "@/lib/auth/rate-limit";
import { clientIp } from "@/lib/auth/session";
import { getShareRaw, updateShare } from "@/lib/baserow/repository";
import { parseShareSlug } from "@/lib/domain/share";

/**
 * ÖFFENTLICH: Liefert den Chiffretext einer Freigabe und zählt den Aufruf.
 * Bewusst POST (nicht beim bloßen Seitenaufruf), damit Link-Vorschauen von Messengern
 * keine Einmal-Links "verbrauchen". Der Server kann den Inhalt nicht entschlüsseln.
 */
// Fabrik statt geteiltem Objekt: ein Response-Body kann nur einmal gelesen werden
const invalid = () => NextResponse.json({ error: "invalid" }, { status: 404, headers: { "Cache-Control": "no-store" } });

const locks = new Map<number, Promise<unknown>>();
async function withLock<T>(id: number, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(id) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(id, next.catch(() => undefined));
  try {
    return await next;
  } finally {
    if (locks.get(id) === next) locks.delete(id);
  }
}

export async function POST(req: Request) {
  const ip = await clientIp();
  if (!hit(`share:${ip}`, 30)) return NextResponse.json({ error: "rate" }, { status: 429 });
  let slug = "";
  try {
    slug = String(((await req.json()) as { slug?: unknown }).slug ?? "");
  } catch {
    return invalid();
  }
  const p = parseShareSlug(slug);
  if (!p) return invalid();

  try {
    return await withLock(p.id, async () => {
      const raw = await getShareRaw(p.id);
      if (!raw) return invalid();
      const a = Buffer.from(raw.share.token), b = Buffer.from(p.token);
      if (a.length !== b.length || !timingSafeEqual(a, b)) return invalid();
      if (!raw.share.active || !raw.ciphertext) return invalid();

      const views = raw.share.views + 1;
      const exhausted = raw.share.maxViews !== null && views >= raw.share.maxViews;
      await updateShare(p.id, {
        views,
        lastViewedAt: new Date().toISOString(),
        // Letzter erlaubter Aufruf: Chiffretext sofort vernichten
        ...(exhausted ? { ciphertext: "" } : {}),
      });
      return NextResponse.json(
        {
          ciphertext: raw.ciphertext,
          passSalt: raw.passSalt || null,
          expiresAt: raw.share.expiresAt,
          remainingViews: raw.share.maxViews === null ? null : raw.share.maxViews - views,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
