import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { baserow } from "@/lib/baserow/client";

/**
 * Authentifizierter Bild-Proxy für Baserow-Uploads (Avatare, Logos).
 * Der Browser muss Baserow so nicht direkt erreichen können.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/media/[name]">) {
  if (!(await getSession())) return new NextResponse(null, { status: 401 });
  const { name } = await ctx.params;
  if (!/^[\w.-]{1,255}$/.test(name) || name.includes("..")) return new NextResponse(null, { status: 400 });
  try {
    const res = await baserow.fetchMedia(name);
    if (!res.ok || !res.body) return new NextResponse(null, { status: res.status === 404 ? 404 : 502 });
    const type = res.headers.get("content-type") ?? "application/octet-stream";
    if (!type.startsWith("image/")) return new NextResponse(null, { status: 415 });
    return new NextResponse(res.body, {
      headers: {
        "Content-Type": type,
        "Cache-Control": "private, max-age=86400, immutable",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
