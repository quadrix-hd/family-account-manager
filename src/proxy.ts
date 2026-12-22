import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/session-token";

/**
 * Erste Verteidigungslinie: Ohne gültige Session gibt es nur /login und /api/health.
 * (Seiten, Server Actions und API-Routen prüfen zusätzlich selbst – Defense in Depth.)
 */
const PUBLIC = ["/login", "/api/health", "/s", "/api/share/open"];

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const isPublic = PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"));
  const session = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);

  if (!session && !isPublic) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname !== "/" ? `?next=${encodeURIComponent(pathname + search)}` : "";
    return NextResponse.redirect(url);
  }
  // Kein Redirect /login → / hier: Das JWT kann gültig, die Sitzung serverseitig aber widerrufen sein
  // (z. B. nach Neustart). Die Login-Seite prüft das selbst – sonst entstünde eine Redirect-Schleife.
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)"],
};
